import { z } from "zod";

export type FilteredUser = {
  id: string;
  name: string;
  username: string;
  // Only returned to the user themself (GET/PATCH /users/me); other users' roles are not public.
  role?: "USER" | "ADMIN";
  avatarUrl?: string | null;
  // Profile visibility and the profiles allowed to see this one. Only the
  // owner (GET/PATCH /users/me, GET /users/profiles) receives these; other
  // requesters get the public shape above.
  visibility?: Visibility;
  viewers?: FilteredUser[];
};

export type FilteredSeries = {
  id: string;
  title: string;
  description?: string | null;
  visibility: Visibility;
  author: FilteredUser;
  movies?: FilteredMovie[];
  moviesPagination?: PaginationMeta;
};

export type FormattedSeries = Omit<FilteredSeries, "movies"> & {
  movies?: FormattedMovie[];
};

export type FilteredMovie = {
  id: string;
  title: string;
  description?: string | null;
  duration: number;
  variants: FilteredMovieVariant[];
  thumbnailUrl?: string | null;
  visibility: Visibility;
  author: FilteredUser;
  series?: FilteredSeries | null;
  createdAt: Date;
  viewers?: FilteredUser[];
};

export type FormattedMovie = Omit<FilteredMovie, "createdAt" | "series"> & {
  createdAt: string;
  series?: FormattedSeries | null;
};

export type FilteredMovieVariant = {
  variantId: string;
  contentUrl: string;
  status: "UPLOADING" | "PROCESSING" | "READY" | "FAILED";
};

export type FormattedPlaylist = Omit<FilteredPlaylist, "movies"> & {
  movies?: FormattedMovie[];
};

export type FilteredPlaylist = {
  id: string;
  title: string;
  description?: string | null;
  visibility: Visibility;
  author: FilteredUser;
  movies?: FilteredMovie[];
};

export const ZBasicVisibility = z.union([
  z.literal("PUBLIC"),
  z.literal("UNLISTED"),
  z.literal("PRIVATE"),
]);

// Movies additionally support LIMITED: visible only to the author, admins,
// and users listed in the movie's viewers.
export const ZVisibility = z.union([
  z.literal("PUBLIC"),
  z.literal("UNLISTED"),
  z.literal("PRIVATE"),
  z.literal("LIMITED"),
]);

export type Visibility = z.infer<typeof ZVisibility>;

// Series and playlists do not support viewer lists (yet), so their API
// accepts only the basic visibility set.
export type BasicVisibility = z.infer<typeof ZBasicVisibility>;

export type PageNavigation = {
  page: number;
  limit: number;
  hasNext: boolean;
  hasPrev: boolean;
};

export type PaginationMeta = PageNavigation & {
  totalCount: number;
  totalPages: number;
};

export type PaginatedResponse<T, P = PaginationMeta> = {
  items: T[];
  pagination: P;
};

export type InvitationSummary = {
  id: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED";
  targetType: "MOVIE" | "PROFILE";
  targetId: string;
  targetLabel: string;
  // Present on received invitations: the profile that sent it.
  inviter?: FilteredUser;
  // Present on sent invitations: the recipient account.
  invitee?: { id: string; name: string };
  // Present on accepted sent invitations: the profile the invitee granted.
  grantedProfile?: FilteredUser;
  createdAt: string;
};
