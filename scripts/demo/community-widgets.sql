-- Optional, for a disposable demo after signing up the first administrator.
-- Leave any saved home layout unchanged.
INSERT INTO core_page_layouts ("pageId", zones)
SELECT 'forum:home', replace($layout${
  "header": [
    {
      "type": "core:community-stats",
      "id": "community-stats",
      "data": {
        "title": null
      }
    }
  ],
  "sidebar-top": [
    {
      "type": "core:online",
      "id": "online",
      "data": {
        "title": null,
        "limit": 5
      }
    },
    {
      "type": "core:staff-online",
      "id": "staff-online",
      "data": {
        "title": null,
        "roles": "STAFF_ID",
        "limit": 4
      }
    },
    {
      "type": "core:role-legend",
      "id": "role-legend",
      "data": {
        "title": null,
        "roles": null
      }
    }
  ],
  "sidebar-bottom": [
    {
      "type": "core:recent-members",
      "id": "recent-members",
      "data": {
        "title": null,
        "limit": 8,
        "hours": "48"
      }
    }
  ],
  "footer": [
    {
      "type": "core:recent-activity",
      "id": "recent-activity",
      "data": {
        "title": null,
        "types": null,
        "limit": 5
      }
    },
    {
      "type": "core:recently-viewed",
      "id": "recently-viewed",
      "data": {
        "title": null,
        "limit": 4
      }
    }
  ]
}$layout$, 'STAFF_ID', "roleId"::text)::jsonb
FROM core_users ORDER BY id LIMIT 1
ON CONFLICT ("pageId") DO NOTHING;
