import {
  type EncodeJob,
  EncodeJobSchema,
  type EncodeProgress,
  EncodeProgressSchema,
} from "@video-host/contracts";
import {
  createClient,
  createSentinel,
  type RedisClientType,
  type RedisSentinelType,
} from "redis";
import {
  REDIS_SENTINEL_HOSTS,
  REDIS_SENTINEL_NAME,
  REDIS_SENTINEL_PASSWORD,
  REDIS_URL,
} from "@/env";

let redisClient: RedisClientType | RedisSentinelType | null = null;

interface SentinelNode {
  host: string;
  port: number;
}

const createRedisClient = (): RedisClientType | RedisSentinelType => {
  // If Sentinel is configured, use Sentinel mode
  if (REDIS_SENTINEL_HOSTS && REDIS_SENTINEL_NAME) {
    const sentinels: SentinelNode[] = REDIS_SENTINEL_HOSTS.split(",").map(
      (host) => {
        const [hostname, port] = host.trim().split(":");
        return { host: hostname, port: parseInt(port || "26379", 10) };
      },
    );

    return createSentinel({
      name: REDIS_SENTINEL_NAME,
      sentinelRootNodes: sentinels,
      sentinelClientOptions: {
        password: REDIS_SENTINEL_PASSWORD,
      },
    });
  }

  // Otherwise, use standard connection
  return createClient({ url: REDIS_URL });
};

export const getRedisClient = async (): Promise<
  RedisClientType | RedisSentinelType
> => {
  if (!redisClient) {
    redisClient = createRedisClient();
    redisClient.on("error", (err: Error) =>
      console.error("Redis Client Error", err),
    );
    await redisClient.connect();
  }
  return redisClient;
};

export const ENCODE_QUEUE_KEY = "video:encode:queue";

export const addEncodeJob = async (job: EncodeJob): Promise<void> => {
  const client = await getRedisClient();
  await client.lPush(
    ENCODE_QUEUE_KEY,
    JSON.stringify(EncodeJobSchema.parse(job)),
  );
};

// Progress tracking
export const ENCODE_PROGRESS_PREFIX = "video:encode:progress:";

// Keep the marker beyond the 24h completion retry window. LPUSH precedes
// marker creation so a queue type error cannot mark a job as delivered.
export async function enqueueBotUpload(job: EncodeJob) {
  const client = await getRedisClient();
  await client.eval(
    `
    if redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
    redis.call('LPUSH', KEYS[1], ARGV[1])
    redis.call('SET', KEYS[2], '1', 'EX', 172800)
    redis.call('SET', KEYS[3], ARGV[2], 'EX', 3600, 'NX')
    return 1`,
    {
      keys: [
        ENCODE_QUEUE_KEY,
        `video:encode:submitted:${job.movieId}:${job.s3Key}`,
        `${ENCODE_PROGRESS_PREFIX}${job.movieId}`,
      ],
      arguments: [
        JSON.stringify(EncodeJobSchema.parse(job)),
        JSON.stringify(EncodeProgressSchema.parse({ status: "queued" })),
      ],
    },
  );
}

export const setEncodeProgress = async (
  movieId: string,
  progress: EncodeProgress,
): Promise<void> => {
  const client = await getRedisClient();
  await client.setEx(
    `${ENCODE_PROGRESS_PREFIX}${movieId}`,
    3600, // 1 hour TTL
    JSON.stringify(EncodeProgressSchema.parse(progress)),
  );
};

export const getEncodeProgress = async (
  movieId: string,
): Promise<EncodeProgress | null> => {
  const client = await getRedisClient();
  const result = await client.get(`${ENCODE_PROGRESS_PREFIX}${movieId}`);
  if (!result) return null;
  try {
    const parsed = EncodeProgressSchema.safeParse(JSON.parse(result));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

const QUEUE_SNAPSHOT_TTL_MS = 2000;
let queueSnapshot: {
  expiresAt: number;
  positions: Promise<Map<string, number>>;
} | null = null;

const loadQueuePositions = async (): Promise<Map<string, number>> => {
  const client = await getRedisClient();
  const queue = await client.lRange(ENCODE_QUEUE_KEY, 0, -1);
  const positions = new Map<string, number>();
  for (let i = 0; i < queue.length; i++) {
    try {
      const job = EncodeJobSchema.parse(JSON.parse(queue[i]));
      // Position from end (1 = next to process)
      if (!positions.has(job.movieId)) {
        positions.set(job.movieId, queue.length - i);
      }
    } catch {
      // Skip malformed entries
    }
  }
  return positions;
};

// The whole queue is scanned at most once per TTL and shared by every SSE
// connection, so the cost no longer scales with connections x queue length.
export const getQueuePosition = async (movieId: string): Promise<number> => {
  const now = Date.now();
  if (!queueSnapshot || queueSnapshot.expiresAt <= now) {
    const positions = loadQueuePositions();
    const snapshot = { expiresAt: now + QUEUE_SNAPSHOT_TTL_MS, positions };
    queueSnapshot = snapshot;
    // Do not cache failures
    positions.catch(() => {
      if (queueSnapshot === snapshot) queueSnapshot = null;
    });
  }
  const positions = await queueSnapshot.positions;
  return positions.get(movieId) ?? -1; // -1: not in queue
};

export const getCachedJson = async <T = unknown>(
  key: string,
): Promise<T | null> => {
  try {
    const client = await getRedisClient();
    const value = await client.get(key);
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    /* Cache is optional; fall back to the database. */
    return null;
  }
};

export const setCachedJson = async (
  key: string,
  value: unknown,
  ttlSeconds: number,
): Promise<void> => {
  try {
    const client = await getRedisClient();
    await client.setEx(key, ttlSeconds, JSON.stringify(value));
  } catch {
    /* Cache is optional; the response is still returned. */
  }
};

export const closeRedis = async (): Promise<void> => {
  const client = redisClient;
  redisClient = null;
  if (!client) return;

  if ("quit" in client && typeof client.quit === "function") {
    await client.quit();
  } else if ("close" in client && typeof client.close === "function") {
    await client.close();
  }
};
