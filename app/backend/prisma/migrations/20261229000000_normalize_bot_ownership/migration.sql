-- BOT profiles are standalone bot identities and must not be owned by an
-- AuthUser account. Legacy source profiles may still be marked BOT while
-- attached to a credentialless legacy-profile account; detach them, then
-- remove those now-empty synthetic accounts. Bots remain available through
-- the bot management API and access is granted via BotManager.
UPDATE `User`
SET `accountId` = NULL
WHERE `kind` = 'BOT' AND `accountId` IS NOT NULL;

DELETE FROM `AuthUser`
WHERE `id` LIKE 'legacy-profile-%'
  AND NOT EXISTS (
    SELECT 1 FROM `User` WHERE `User`.`accountId` = `AuthUser`.`id`
  );
