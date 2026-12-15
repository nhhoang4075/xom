INSERT INTO "user_items" ("user_id", "item_key")
SELECT u."id", i."item_key"
FROM "users" u
CROSS JOIN LATERAL (VALUES (u."look" -> 'outfit' ->> 'itemKey'), (u."look" -> 'hair' ->> 'itemKey')) AS part("item_key")
JOIN "items" i ON i."item_key" = part."item_key"
WHERE part."item_key" IN ('hair_10', 'hair_11', 'hair_12', 'hair_13', 'hair_14', 'hair_15', 'hair_16', 'hair_17', 'hair_18', 'hair_19', 'hair_20', 'hair_21', 'hair_23', 'hair_24', 'hair_25', 'hair_26', 'outfit_05', 'outfit_07', 'outfit_11', 'outfit_14', 'outfit_16', 'outfit_19', 'outfit_20', 'outfit_21')
ON CONFLICT ("user_id", "item_key") DO NOTHING;
