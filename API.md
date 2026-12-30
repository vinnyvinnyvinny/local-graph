# API reference

Base URL: `http://localhost:9875`

Bodies are JSON. Errors look like `{ "error": "What went wrong", "code": "unknown_collection" }`. The message is for people, and `code` is for your app. Misspelt field names are refused, not ignored.

| Status | `code` | Meaning |
|---|---|---|
| `400` | `invalid_request`, `unknown_type` | Something in the request is wrong |
| `401` | `invalid_api_key` | The service has a key, and the request didn't send it. Every request except `GET /` and `GET /health` needs it, as `Authorization: Bearer YOUR_KEY` |
| `403` | `forbidden` | The `Host` or `Origin` isn't allowed: see `ALLOWED_HOSTS` |
| `403` | `read_only_key` | The request would change something, and was sent with the `READ_API_KEY`: see [Read-only key](README.md#read-only-key). Or with an app's key, to a collection that it can only read |
| `403` | `collection_not_allowed` | The app's key doesn't cover that collection, which may or may not exist: see [Keys for some collections](README.md#keys-for-some-collections) |
| `404` | `unknown_collection`, `unknown_source`, `unknown_type`, `unknown_thing`, `not_found` | No such collection, source, type, thing or address |
| `409` | `collection_exists`, `type_exists`, `type_in_use`, `merge_conflict`, `import_in_progress` | The collection or type already exists, the type is still used, a merge needs a choice, or another import is running |
| `413` | `file_too_large` for an import, otherwise `invalid_request` | The request is too large |
| `500` | `internal_error` | Something else went wrong. The service's log says more |
| `503` | | Only from `/health`: the database can't be read |

Ids, types, sources and names are text of 1 to 512 characters, without spaces at either end. Capitals matter in ids, types and sources. Encode special characters in addresses.

## What stays the same

**This is the promise from version 1.0.0 on.** Until then, a new version can still change anything here, and the [changelog](CHANGELOG.md) says so.

Anything that would break an app written for 1.0.0 waits for 2.0.0. That covers:

- **Requests:** their addresses, fields, defaults and limits. A limit can go up, but not down.
- **Answers:** their fields and what they mean, and the statuses and codes in the table above.
- **Settings:** the names and defaults in the README's [Settings](README.md#settings), port 9875, and the `/data` folder in the Docker image.
- **Your data:** a new version opens what any older one stored, and imports any older one's exported files.

**Versions such as 1.1.0 can add things,** so write your app to allow for them:

- Answers can have new fields. Ignore any you don't know.
- Requests can have new optional fields, and there can be new addresses.

**These can change at any time:**

- The wording of error messages. Go by `code`.
- The browser page, the logs, speed and memory use.
- The database file itself. Use the API or an export to read your data, not the file.
- Which routes are given when there are more than five equally short ones, and how much a question can look through before it stops. `complete` always says if it did.

**Going back to an older version isn't promised.** It may refuse to open data that a newer one has used. Export your collections before updating if you may want to go back.

## Collections

A collection is a separate set of links. It is created when first used. Names can have up to 100 letters, numbers, dots, dashes and underscores.

### GET /collections

```json
{ "collections": [ { "name": "shop", "things": 4, "links": 3 } ] }
```

With an app's key, only the collections that it can read are listed.

### GET /collections/:name

```json
{
  "name": "shop", "things": 4, "links": 3, "unlinked": 0,
  "types": [ { "type": "fits", "links": 2 }, { "type": "supplied by", "links": 1 } ],
  "sources": [ { "source": "stock-list", "links": 3, "updated_at": "2026-12-27T20:00:00.000Z" } ]
}
```

- `types`: as in `GET /collections/:name/types`.
- `links`: a link that two sources have counts twice.
- `unlinked`: things that are kept, but have no links.
- `updated_at`: when the source last sent links.

### DELETE /collections/:name

Deletes a collection and everything in it. Answers `204`.

## Types of link

Each collection has a list of the types it allows. Types stay on it when no link uses them.

### GET /collections/:name/types

```json
{ "types": [ { "type": "fits", "description": "A part works in a machine", "links": 2 }, { "type": "supplied by", "links": 1 } ] }
```

### PUT /collections/:name/types

Adds types to the list, and leaves the others alone.

```json
{ "types": [ { "type": "fits", "description": "A part works in a machine" }, { "type": "supplied by" } ] }
```

`description` is optional, up to 2,000 characters. Sending a type again replaces its description. Answers with the whole list, as above.

### POST /collections/:name/types/rename

```json
{ "from": "freind of", "to": "friend of" }
```

Renames a type, and so every link that has it. Answers with the whole list. If the new name is already on the list, it is refused with `409`: merge them instead.

### POST /collections/:name/types/merge

```json
{ "from": "pal of", "into": "friend of" }
```

Makes two types into one. Every link of type `from` gets the type `into`, and `from` goes from the list. If `into` has no description, it takes the other's.

```json
{ "changed": 12, "joined": 2, "types": [ { "type": "friend of", "links": 40 } ] }
```

- `changed`: links that now have the other type.
- `joined`: links that the same source already had under both types, which became one.

If a source has the same link under both, but with different dates, notes or directions, the merge is refused with `409`, and nothing changes. The answer says how many there are in `conflicts`, with up to 20 `examples`. To go ahead, add `"keep": "into"` or `"keep": "from"`, to say which type's version to keep.

### DELETE /collections/:name/types/:type

Answers `204`. If links still use the type, it is refused with `409`, and `links` in the answer says how many.

## Links

| Field | | |
|---|---|---|
| `from`, `to` | required | The ids of two different things. They are created if needed |
| `type` | required | How they are linked, read from `from` to `to`, such as `fits`. It must be on the collection's list |
| `both_ways` | optional | `true` if it reads the same from either end, such as `friend of` |
| `since`, `until` | optional | Dates, such as `2024-03-01`. A link counts from `since` to `until`, including both days. Days are in the service's `GRAPH_TIME_ZONE`, or UTC if that isn't set |
| `note` | optional | Up to 2,000 characters |

A link that goes both ways is the same whichever end comes first, so answers can show its ends swapped.

If any type isn't on the list, the whole request is refused with `400`, and nothing is saved:

```json
{ "error": "Not on this collection's list of types: \"freind of\". …", "code": "unknown_type", "unknown_types": ["freind of"] }
```

To add new types along with the links, add `"allow_new_types": true` to either request below. The answer then lists the ones it added, in `new_types`.

### PUT /collections/:name/sources/:source

Makes the source hold exactly these links. Those it had before that aren't in the list are removed.

```json
{ "links": [ { "from": "pump-P9", "type": "supplied by", "to": "acme", "since": "2024-03-01", "note": "Contract 118" } ] }
```

```json
{ "added": 1, "updated": 0, "unchanged": 0, "removed": 3 }
```

An empty list is refused unless you add `"allow_empty": true`, so that a failed export can't wipe a source.

### PUT /collections/:name/links

Adds links to a source, or updates ones it has, and leaves its others alone.

```json
{ "source": "stock-list", "links": [ { "from": "pump-Q1", "type": "fits", "to": "washer-W7" } ] }
```

```json
{ "added": 1, "updated": 0, "unchanged": 0 }
```

### POST /collections/:name/links/remove

```json
{ "links": [ { "source": "stock-list", "from": "pump-Q1", "type": "fits", "to": "washer-W7" } ] }
```

Answers `{ "removed": 1 }`. Links that aren't there are skipped. The same link from another source stays.

### DELETE /collections/:name/sources/:source

Removes everything from one source. Answers `204`.

## Things

A thing appears when a link mentions it, and goes when its last link does. One that you send yourself, as below, stays until you delete it.

### PUT /collections/:name/things

```json
{ "things": [ { "id": "theodore", "name": "Theodore Hart", "other_names": ["Theo"], "labels": { "kind": "person" } } ] }
```

Answers `{ "things": 1 }`, the number sent. Everything but `id` is optional. Sending a thing again replaces its names and labels, and doesn't touch its links. Labels are text, numbers, true or false, or lists of those.

### DELETE /collections/:name/things/:id

Removes a thing and every link to it, from all sources. Answers `204`. If a source still lists it, sending that source again brings it back.

### POST /collections/:name/find

Finds things by name, by labels, or both. The other questions need ids, so that a shared name can't give an answer about the wrong one.

```json
{ "name": "theodore", "filter": { "kind": "person" }, "limit": 1000 }
```

```json
{ "complete": true, "count": 1, "results": [
  { "id": "theodore", "name": "Theodore Hart", "other_names": ["Theo"], "labels": { "kind": "person" }, "exact": false }
] }
```

A match has every word asked for in one of its names, ignoring capitals and accents. Parts of words don't match. `exact` means it is the whole name, or the thing's id. Exact matches come first.

To list everything with some labels, leave out `name`: `{ "filter": { "kind": "machine" } }`. Those results are in order of id, without `exact`.

## Looking at what is stored

The browser page's Map, Links and Things tabs use these. Everything in the bodies is optional. To go on from an earlier answer, send its `next` as `after`. `total` is how many match, on all pages together.

### POST /collections/:name/links/list

```json
{ "match": "acme", "type": "supplied by", "source": "stock-list", "state": "current", "among": ["acme", "pump-P9"], "limit": 100, "after": "17" }
```

- `match`: part of the id or a name of the thing at either end, ignoring capitals and accents in names.
- `state`: `current`, `ended` or `not_started`. Without it, links with any dates are listed.
- `among`: up to 10,000 ids. Only links with both ends among them are listed.
- `limit`: 1 to 10,000. The default is 100.

```json
{ "complete": false, "stopped_by": "limit", "next": "18", "total": 3, "links": [
  { "from": "pump-P9", "type": "supplied by", "to": "acme", "to_name": "Acme", "source": "stock-list", "since": "2024-03-01", "note": "Contract 118", "state": "current" }
] }
```

A link that two sources have is listed twice, once for each.

### POST /collections/:name/things/list

Lists things in order of id, including ones that only links mention.

```json
{ "match": "dish", "filter": { "kind": "machine" }, "linked": true, "limit": 100, "after": "acme" }
```

- `match`: part of the id or a name. Unlike `find`, parts of words match.
- `linked`: `true` for things with links, `false` for things without.

```json
{ "complete": true, "total": 1, "things": [
  { "id": "dishwasher-X200", "name": "Dishwasher X200", "labels": { "kind": "machine" }, "links": 2, "kept": true }
] }
```

- `links`: counts a link that two sources have twice.
- `kept`: `true` if you sent the thing itself, so it stays when its last link goes.

## Questions

All answers have:

- `complete`: whether this is every match among the links you sent, within what you asked.
- `stopped_by`, if it isn't: `limit`, or `work` if there were too many links to look through.

- `more_steps`, for `connected`, and for `route` if there is none: whether links lead further than the steps you asked for. **`complete` only covers those steps,** so for everything, ask again with more `steps` until this is `false`. `filter` doesn't count here: what is further away may not match it. It isn't there if `complete` is `false`.

local-search uses the first two fields, from its version 0.5 on.

If `follow` has a type that isn't on the collection's list, the question is refused with `400`, and `unknown_types` names it.

These can be used in all three:

| Field | Default | |
|---|---|---|
| `follow` | every type, both ways | Which types of link to follow, and which way: `out` (`from` to `to`), `in` (`to` to `from`) or `both`. Links that go `both_ways` can be followed either way |
| `any_date` | `false` | Include links that have ended, or not started |

### POST /collections/:name/connected

What is connected to this?

```json
{ "from": "acme", "steps": 2, "follow": { "supplied by": "in", "fits": "out" }, "filter": { "kind": "machine" }, "not_through": [], "limit": 1000 }
```

| Field | Default | |
|---|---|---|
| `from` | required | An id |
| `steps` | 1 | How far to go, up to 6 |
| `filter` | none | Return only things with these labels. Every label given must match, and in lists, one item in common is enough. Other things are still passed through |
| `not_through` | none | Ids of up to 100 things not to pass through. They can still be results |
| `limit` | 1,000 | Up to 10,000 |

```json
{ "complete": true, "more_steps": false, "count": 1, "results": [
  { "id": "dishwasher-X200", "name": "Dishwasher X200", "labels": { "kind": "machine" }, "steps": 2, "route": [
    [ { "from": "pump-P9", "type": "supplied by", "to": "acme", "sources": ["stock-list"], "details": [ { "source": "stock-list", "since": "2024-03-01", "note": "Contract 118" } ] } ],
    [ { "from": "pump-P9", "type": "fits", "to": "dishwasher-X200", "sources": ["stock-list"] } ] ] }
] }
```

Each thing appears once, nearest first, with one shortest `route` to it. A route is a list of steps, and each step is a list of **every** link between those two things, of the types you follow. `details` is there if a source gave dates or a note. There may be other routes, through other things: to see them, ask for the route.

### POST /collections/:name/route

How are these two connected?

```json
{ "from": "acme", "to": "pump-Q1", "max_steps": 6, "not_through": [] }
```

`max_steps` can be up to 6, which is the default. `not_through` works as above.

```json
{ "complete": true, "steps": 3, "searched_steps": 3, "routes": [ [
  [ { "from": "pump-P9", "type": "supplied by", "to": "acme", "sources": ["stock-list"] } ],
  [ { "from": "pump-P9", "type": "fits", "to": "dishwasher-X200", "sources": ["stock-list"] } ],
  [ { "from": "pump-Q1", "type": "fits", "to": "dishwasher-X200", "sources": ["stock-list"] } ]
] ] }
```

- `routes`: the shortest ones, up to 5, each through different things. The steps are as for `connected`. If there are more, `complete` is `false`.
- If there is no route, `steps` is `null` and `routes` is empty. `searched_steps` says how far it looked.

### POST /collections/:name/shared

What is linked directly to all of these?

```json
{ "things": ["pump-P9", "pump-Q1"], "follow": { "fits": "out" }, "filter": { "kind": "machine" }, "limit": 1000 }
```

`things` has 2 to 20 ids. `filter` and `limit` work as for `connected`.

```json
{ "complete": true, "count": 1, "results": [
  { "id": "dishwasher-X200", "links": [
    { "from": "pump-P9", "type": "fits", "to": "dishwasher-X200", "sources": ["stock-list"] },
    { "from": "pump-Q1", "type": "fits", "to": "dishwasher-X200", "sources": ["stock-list"] } ] }
] }
```

`links` has every link between the result and the things you gave.

## Export and import

### GET /collections/:name/export

Downloads the collection as it is at that moment, with one line of JSON for each type of link, each thing you sent yourself, and each link.

### POST /collections/:name/import

Send an exported file as the body. The name doesn't have to be the one it was exported from.

| Address | If the collection exists |
|---|---|
| `/collections/shop/import` | Refuse, with `409` |
| `/collections/shop/import?mode=merge` | Add what is in the file, including its types. Where both have the same type, thing or link, the file's is kept |
| `/collections/shop/import?mode=replace` | Swap everything for what is in the file |

Answers `{ "types": 2, "things": 3, "links": 5 }`. A damaged or incomplete file is refused, and changes nothing.

## GET /access

```json
{ "access": "read_only" }
```

`read_only` if the request was sent with the `READ_API_KEY`, and `read_write` if it can also make changes, including when the service has no key.

With an app's key, `collections` says what it can use, and `access` is the most that it can do in any of them. A name that ends in `*` covers every name that starts that way:

```json
{ "access": "read_write", "collections": [ { "name": "recipes", "access": "read_write" }, { "name": "work-*", "access": "read_only" } ] }
```

## GET /health

```json
{ "status": "ok", "version": "0.8.0" }
```

This reads the database each time. If it can't be read, or its file is gone, the answer is `503`, with `"status": "error"`. With Docker, the container then shows as unhealthy.
