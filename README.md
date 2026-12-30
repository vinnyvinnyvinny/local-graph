# local-graph

A small graph store for your app: it remembers how things are connected, and answers exact questions about it. (A graph here means things and the links between them, not a chart.) It runs on your own computer. Send it links, such as "pump P9 fits dishwasher X200", then ask what is connected, how, and what is shared. Every answer says whether it is the full list. It needs no AI model, and keeps everything in one file.

**Port:** 9875
**Requires:** Docker

## Quick start

In a new folder:

```bash
curl -fO https://raw.githubusercontent.com/vinnyvinnyvinny/local-graph/v0.9.0/docker-compose.yml
docker compose up -d
```

To use it in your browser, open [http://localhost:9875](http://localhost:9875). The page can do everything the API can. To use it from code, carry on below.

Say which types of link to allow, then send some links:

```bash
curl -X PUT http://localhost:9875/collections/shop/types -H 'Content-Type: application/json' -d '{
  "types": [
    { "type": "fits", "description": "A part works in a machine" },
    { "type": "supplied by" }
  ]
}'

curl -X PUT http://localhost:9875/collections/shop/sources/stock-list -H 'Content-Type: application/json' -d '{
  "links": [
    { "from": "pump-P9", "type": "fits", "to": "dishwasher-X200" },
    { "from": "pump-P9", "type": "supplied by", "to": "acme" },
    { "from": "pump-Q1", "type": "fits", "to": "dishwasher-X200" }
  ]
}'
```

Then ask which machines depend on Acme. The answer is two steps away: from Acme to its pump, and from the pump to the dishwasher.

```bash
curl http://localhost:9875/collections/shop/connected -H 'Content-Type: application/json' \
  -d '{ "from": "acme", "steps": 2, "follow": { "supplied by": "in", "fits": "out" } }'
```

Every request is described in [API.md](API.md), along with [what stays the same](API.md#what-stays-the-same) between versions.

## Is it what you need?

| You want to | Use |
|---|---|
| Get every connected thing, not just the best few | local-graph |
| Find text about a subject | [local-search](https://github.com/vinnyvinnyvinny/local-search) |
| Look one step along links your app already keeps in a database | That database |
| Search by patterns, or rank by importance | A graph database, such as Neo4j |

## Why not just use a database table?

Storing links in a table is easy. The work is in everything around it, which you would have to write and test yourself:

| You need | With your own table | With local-graph |
|---|---|---|
| Follow links several steps | A recursive query that can't loop, takes the shortest way, and follows some types forwards and others backwards | One request |
| Trust the answer | Code to notice when a limit cut it short | `complete` in every answer |
| Show why two things are connected | Code to keep the route, and where each link came from | The route and its sources, in every answer |
| Take in a new export of your data | Work out what was added, changed and removed, without touching links from elsewhere, or leaving it half done if something fails | One request for each source |
| Avoid misspelt types | A list of types, and code to rename and merge them | Built in |
| Find "Zoe" when it's written "Zoë" | An index of names without accents and capitals | Built in |
| Look at the data, and back it up | An admin page, export and import | Built in |

The tests ask thousands of random questions, and compare each answer with a deliberately simple second version.

**A table is the better choice** if only one app uses the links, it already has a database, and you only look one step away. It also saves running another service, and the links can change in the same transaction as the rest of your data.

### Together with the rest of local-ai-kit

[local-ai-kit](https://github.com/vinnyvinnyvinny/local-ai-kit) is **the local building blocks for AI apps**: small services that run on your own computer. Each does one job that you would otherwise build and look after yourself:

| Tool | What it adds |
|---|---|
| local-graph | Exactly which things are connected, and how |
| [local-search](https://github.com/vinnyvinnyvinny/local-search) | Finding text by meaning, using [local-embed](https://github.com/vinnyvinnyvinny/local-embed) |
| [local-transcribe](https://github.com/vinnyvinnyvinny/local-transcribe) | Turning recordings into text |
| [local-speak](https://github.com/vinnyvinnyvinny/local-speak) | Reading answers aloud |

**Some questions need two of them.** "Are there any recalls affecting machines that depend on Acme?" needs an exact list of machines, then a search by meaning in the recall notices:

1. Ask local-graph what is connected to `acme`, as in the quick start. The answer includes `dishwasher-X200`.
2. Ask local-search about those machines only. Each notice was stored there with a label saying which machines it is about.

```bash
curl http://localhost:9878/collections/recalls/search -H 'Content-Type: application/json' \
  -d '{ "query": "safety recall", "filter": { "machines": ["dishwasher-X200"] }, "limit": 1000 }'
```

The search returns up to 1,000 notices, best matches first. The answer says `"complete": true` if that is all of them. If not, `stopped_by` says why. This needs local-search 0.5 or later.

Search alone could miss a notice that never mentions Acme. Links alone can't read the notices. Doing both in your own database means adding an embedding model, vector search, and keeping the embeddings up to date.

**You bring the language model.** None of these reasons or writes answers. With local-graph, your model can be given exact facts and where they came from, instead of having to guess how things are connected.

The services also work the same way: JSON over HTTP, a page to try each one, the same optional API key, and data that stays on your computer. From version 0.6, the kit can start local-graph along with the others, or on its own.

## What to know

- **You choose the ids and the [types of link](#types-of-link).** Nothing about any subject is built in.
- **It can be the base for a knowledge graph,** but isn't one by itself. Finding facts in text, deciding when two names mean the same thing, and working out new facts, such as "cousin" from "parent of", are left to your app.
- **"Complete" means every match among the links you sent.** It can't know about ones you didn't.
- **Say which links to follow when going more than one step.** Otherwise answers can reach unrelated things: from Acme, to its pump, to a dishwasher, to another firm's pump.
- **Links that have ended or not started are left out,** unless a question asks for them. The day changes at midnight UTC, unless you set [`GRAPH_TIME_ZONE`](#settings) to where you are.
- **Record events as things.** If two people met three times, link both to each of the three meetings, so that each keeps its own date.
- **Collections are not a security barrier.** Anyone who can reach the service can read everything in it, unless you [set an API key](#api-key). Then anyone with the key can.

### Types of link

Each collection has a list of the types it allows, such as `fits`. A link with any other type is refused, and nothing in that request is saved, so a spelling mistake can't quietly become a new type. Capitals matter.

- **To add types,** use `PUT /collections/:name/types`. Or add `"allow_new_types": true` when sending links, which adds any that are missing. Use that only when you mean to.
- **To see the list,** with descriptions and how many links use each, use `GET /collections/:name/types`.
- **To tidy the list,** rename a type, or merge two into one. Their links change too. A type that links still use can't be removed.

### Keeping links up to date

Every link belongs to a source, such as a file or another system. When it changes, send its full list again with `PUT /collections/:name/sources/:source`. Links that are no longer in it go, and other sources are untouched. If anything in the request is wrong, nothing changes.

## Your data

Links are in the Docker volume `local-graph_data`, unencrypted. **`docker compose down -v` deletes them.** `docker compose down` does not.

To back up a collection, or move it to another computer:

```bash
curl -f http://localhost:9875/collections/shop/export -o shop.jsonl
curl -f http://localhost:9875/collections/shop/import -H 'Content-Type: application/x-ndjson' --data-binary @shop.jsonl
```

## Settings

Download [.env.example](.env.example), save it as `.env`, edit it, then run `docker compose up -d`.

| Variable | Default | Description |
|---|---|---|
| `PORT` | `9875` | Service port (the host port with Docker) |
| `BIND_ADDRESS` | `127.0.0.1` | Host address to listen on, with Docker. Another one needs an [API key](#api-key) |
| `HOST` | `127.0.0.1` | The same, without Docker |
| `ALLOWED_HOSTS` | none | Extra host names to accept, comma-separated |
| `API_KEY` | none | A key that every request must send, or `open` for none. See [API key](#api-key) |
| `READ_API_KEY` | none | A second key that can only read. See [Read-only key](#read-only-key) |
| `COLLECTION_KEYS` | none | Keys that only open some collections. See [Keys for some collections](#keys-for-some-collections) |
| `GRAPH_TIME_ZONE` | `UTC` | Where you are, such as `Europe/London`, so that links with dates start and end at your midnight |
| `GRAPH_DATA_DIR` | `~/.local-graph` | Where data is kept, without Docker |
| `GRAPH_MAX_REQUEST_MB` | `50` | Largest ordinary request |
| `GRAPH_MAX_IMPORT_MB` | `256` | Largest file to import |
| `GRAPH_MEMORY_LIMIT` | `1g` | Memory limit, with Docker |

Logs never contain your ids, names, notes or questions.

## API key

By default only this computer can connect, and no key is needed. To let in only apps that know a key, make one:

```bash
openssl rand -hex 32
```

Put it in `.env` as `API_KEY=...` and run `docker compose up -d`. Then send it with every request:

```bash
curl http://localhost:9875/collections -H "Authorization: Bearer YOUR_KEY"
```

The browser page asks for it, and forgets it when you close the tab. To check that it is on, the same command without the header should answer `401`.

- `GET /health` and the page itself stay open, so that Docker and apps can see the service is running. Neither shows your data or the key.
- Whoever has this key can read, change and delete every collection. For apps that only need to read, there is a [read-only key](#read-only-key), and for those that only need some collections, [keys of their own](#keys-for-some-collections).
- **If other devices can connect, it needs a key.** With `BIND_ADDRESS=0.0.0.0` and no key at all, the service doesn't start. If you want to let anyone who can connect do everything, set `API_KEY=open`.
- **The key isn't encrypted on its way,** and nor is anything else. Beyond this computer, use a network you trust, or put a proxy with HTTPS in front.

### Read-only key

An app or AI agent that only looks things up can have a key that can't add, change or delete anything. Make another key, and put it in `.env` as `READ_API_KEY=...`, beside `API_KEY`. Then give that app this key instead.

- It can ask questions, list and export. Anything else answers `403`, with the code `read_only_key`. The browser page hides what it can't do.
- **It can read every collection,** and copy it all with an export. It protects against damage, not against seeing things.
- It must be different from `API_KEY`, or the service refuses to start.
- **With only this key, and no `API_KEY`, the service is read-only for everyone.** Every request then needs it, and nobody can make changes until you set `API_KEY`.

### Keys for some collections

To keep apps or AI agents out of each other's collections, give each a key of its own. List them in `.env`, one on each line: a name, a key, then the collections it can use:

```text
COLLECTION_KEYS='
recipes    KEY_1  recipes:write
work       KEY_2  work-*:write
assistant  KEY_3  recipes:read work-notes:read
'
```

- **`read`** is what a read-only key can do, in that collection. **`write`** is everything, including creating and deleting it. `work-*` covers every name that starts with `work-`.
- Any other collection answers `403`, with the code `collection_not_allowed`, whether or not it exists. `GET /collections` leaves it out.
- `API_KEY` and `READ_API_KEY` still open every collection, so don't give those to an app that you want to limit. Every key must be different.
- **With any app's key, every request needs a key,** even if there is no `API_KEY`.
- In a list that local-graph and local-search share, `graph/recipes:read` is only for local-graph, and `search/recipes:read` only for local-search.
- To change a key without stopping the app, add a second line with the same name and a new key, move the app to it, then remove the old line. Changes count from the next `docker compose up -d`.
- **This separates apps, not the people who use them.** If an app has several users, it must still check who can see what.
- Links never cross collections, so nor do answers. If one app needs to follow links through everything, keep them in one collection.

## Reaching it from another container

Attach the other container to the `local-graph` network, and use `http://local-graph:9875`. With Docker Desktop, `http://host.docker.internal:9875` works as well.

## Speed

Measured on a small desktop computer, with made-up links where a few things have thousands each:

| | 10,000 links | 100,000 links | 1 million links |
|---|---|---|---|
| Send them all | 0.2 s | 3 s | 40 s |
| What is directly connected | about 1 ms | about 1 ms | about 1 ms |
| Three steps, following one type | about 1 ms | about 1 ms | about 1 ms |
| Three steps, following everything, first 1,000 results | 40 ms | 35 ms | 40 ms |
| How two things are connected | 45 ms | 0.5 s | 0.8 s, mostly stopped early |

These are typical times: some questions take longer. A question looks at up to 200,000 links, which takes a second or two. Then it stops, and answers `"complete": false`. To stay under that, use `follow`, fewer steps, or `not_through` for things that are linked to nearly everything.

It handles one request at a time, so others wait while a large update is saved.

## Development

Its errors, field names and settings follow [the rules that all of local-ai-kit's tools share](https://github.com/vinnyvinnyvinny/local-ai-kit/blob/main/CONVENTIONS.md).

Needs Node.js 24 and pnpm 11.

```bash
pnpm install
pnpm test
```

To test an image:

```bash
docker build -t local-graph:dev .
scripts/smoke-test.sh local-graph:dev
scripts/test-upgrade.sh local-graph:dev
```

The second one stores data with every earlier release, and checks that the image opens it all.

To run your changes beside an installed copy, on port 9975:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

[DESIGN.md](DESIGN.md) explains how it works.

### Releasing

1. Set the new version in `package.json`, `docker-compose.yml` and the README's download link, and describe it in `CHANGELOG.md`.
2. Once that is on `main` and its checks pass, push a matching tag such as `v0.1.1`.

GitHub then tests the image on Intel/AMD and ARM, and publishes it only if both pass.

## Licence

[MIT](LICENSE). The Docker image also contains third-party packages under their own licences: see [the notices](THIRD-PARTY-NOTICES.txt).
