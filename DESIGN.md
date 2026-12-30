# local-graph: design

This was first called local-links. It was renamed because that sounded like bookmarks, and "graph" is the usual word among developers for things and the links between them.

**Status:** version 0.1.0 was released on 28 December 2026. [API.md](API.md) has every request in full. Where the two differ, API.md is right.

## Summary

A small service that remembers how things are connected, and answers exact questions about it. An app sends it links, such as "pump P9 fits dishwasher X200", then asks what is connected, how, and what is shared.

It is the fifth service in local-ai-kit. It needs no AI model, and works alone or beside local-search.

**Aim:** complete, checkable answers about connections, without the app builder writing the storage, updating and route-finding.

**The main risk:** no other app is known to need it yet, and a plain SQLite table may be enough for some.

## Who it is for

| App | Question | Why search isn't enough |
|---|---|---|
| Repair shop | Which machines are affected if this supplier closes? | It needs every machine, not the best five |
| Project records | We're dropping the old payment system. What depends on it? | Missing one has a real cost |
| Family history | How is Tom related to Grace? | No single record holds the answer |
| Personal assistant | Who do these two people both know? | It means comparing two complete lists |

It is **not** for finding text about a subject. local-search does that, and in a test on 27 December 2026, following links did not improve it. Writing the connections into the text did.

## What the first version does

| Request | What it does |
|---|---|
| `PUT /collections/:name/links` | Add or update links |
| `PUT /collections/:name/sources/:source` | Replace everything from one source, in one step |
| `DELETE /collections/:name/sources/:source` | Remove everything from one source |
| `POST /collections/:name/links/remove` | Remove single links |
| `GET` and `PUT /collections/:name/types`, `POST …/types/rename`, `POST …/types/merge`, `DELETE …/types/:type` | See and manage the types of link allowed |
| `PUT /collections/:name/things` | Add names and labels to things |
| `DELETE /collections/:name/things/:id` | Remove a thing, and every link to it |
| `POST /collections/:name/find` | Find a thing by name |
| `POST /collections/:name/connected` | What is connected to this? |
| `POST /collections/:name/route` | How are these two connected? |
| `POST /collections/:name/shared` | What do these have in common? |
| `GET /collections/:name/export`, `POST …/import` | Back up, or move to another computer |
| `GET /collections`, `GET` and `DELETE /collections/:name`, `GET /health` | As in local-search |

### Adding links

```json
{ "source": "stock-list",
  "links": [
    { "from": "pump-P9", "type": "fits", "to": "dishwasher-X200" },
    { "from": "pump-P9", "type": "supplied by", "to": "acme", "since": "2024-03-01", "note": "Contract 118" }
] }
```

- **The app chooses the ids and the types.** Nothing about any subject is built in. Things are created when a link first mentions them.
- **A type has to be on the collection's list first.** Otherwise the whole request is refused, so a spelling mistake can't become a new type. `"allow_new_types": true` adds any that are missing.
- **A type is read from `from` to `to`.** For ones that read the same both ways, such as "friend of", add `"both_ways": true`.
- **`source` is required.** The same link from two sources is kept twice and shown once, with both sources. It goes only when both have dropped it.
- `since`, `until` and `note` are optional, and returned with the link. **A link that has ended or not started is left out of answers**, so a former supplier doesn't appear as a current one. Add `"any_date": true` to a question to include it.
- **Events are things, not links.** For two people who met three times, link both to each of the three events. Each meeting then keeps its own date, and none is lost.

### Replacing a source

`PUT /collections/shop/sources/stock-list` takes the full, current list. Links from that source that are no longer in it are removed, and other sources are untouched. If anything in the request is wrong, nothing changes. The answer says how many were added, removed and unchanged.

An empty list is refused unless the request says `"allow_empty": true`, so a failed export can't wipe a source.

### Removing links and things

- **One link:** send its `source`, `from`, `type` and `to` to `links/remove`. The same link from another source stays.
- **One thing:** deleting it removes its names, its labels and every link to it, from all sources. If a source still lists it, the next update brings it back, so remove it there too.
- **Leftovers:** when a thing's last link goes, the thing goes too, unless it was sent itself, with a name, labels or only its id. Those are kept until deleted, and `GET /collections/:name` counts them as `unlinked`.

### Names

```json
{ "things": [ { "id": "theodore", "name": "Theodore Hart", "other_names": ["Theo"], "labels": { "kind": "person" } } ] }
```

`find` ignores capitals and accents, and returns every match. It never guesses which one was meant. The other questions take ids, so a shared name can't quietly give an answer about the wrong person.

### What is connected to this?

```json
{ "from": "acme", "steps": 2, "follow": { "supplied by": "in", "fits": "out" }, "filter": { "kind": "machine" } }
```

```json
{ "complete": true, "more_steps": false, "count": 1, "results": [
  { "id": "dishwasher-X200", "steps": 2, "route": [
    [ { "from": "pump-P9", "type": "supplied by", "to": "acme", "sources": ["stock-list"] } ],
    [ { "from": "pump-P9", "type": "fits", "to": "dishwasher-X200", "sources": ["stock-list"] } ] ] }
] }
```

| Field | Default | What it does |
|---|---|---|
| `steps` | 1 | How far to go, up to 6 |
| `follow` | all, both ways | Which types of link to follow, and which way: `out` (`from` to `to`), `in` (`to` to `from`) or `both` |
| `filter` | none | Return only things with these labels. Others are still passed through |
| `not_through` | none | Don't pass through these things. Useful for one that is linked to nearly everything |
| `limit` | 1,000 | The most results to return, up to 10,000 |

**Use `follow` for more than one step.** Without it, answers can reach unrelated things: from Acme to its pump, to a dishwasher, to another firm's pump that also fits that dishwasher, to a machine Acme has nothing to do with. One direction for the whole question isn't enough either, because this one goes `in` along "supplied by", then `out` along "fits". A link added with `both_ways` can be followed either way, whatever `follow` says for its type.

### How are these two connected?

`{ "from": "tom", "to": "grace", "max_steps": 6 }` returns the shortest route, and others of the same length, up to 5. `follow`, `not_through` and `any_date` work as above. If there are more than 5, `complete` is `false`.

### What do these have in common?

`{ "things": ["oscar", "lena"], "follow": { "friend of": "both" } }` returns everything linked directly to all of them, with the link to each.

## "Complete"

Complete lists are the main reason to use this, so every answer says whether it is one.

- `complete: true` means every match among the **stored links**, within the steps, `follow` and filters asked for. Ended links are left out unless asked for. It can't know about links the app never sent.
- `more_steps` says whether links lead further than the steps asked for. Counting those as incomplete would make nearly every one-step answer incomplete, and people would stop looking at `complete`.
- `complete: false` comes with `stopped_by`: `limit`, or `work` if the search reached its safety limit on links examined.
- "No route" is only stated when the search finished. The answer says how many steps it covered.
- An unknown id gives `404`, not an empty list.

## How it works

- **Storage:** one SQLite file with things, names, links and sources.
- **Questions:** it walks outwards one step at a time, using indexes in both directions, and visits each thing once. That gives the shortest route and can't loop.
- **Changes** happen in one transaction, so a question never sees half an update.
- **Limits:** a question looks at up to 200,000 links, then stops and says so. On made-up links where a few things have thousands each, the broadest questions took 1 to 1.5 seconds, and ordinary ones under 1 ms, with up to 1 million links. The README has the figures.

### Settled while building

- **A link that goes both ways is the same whichever end comes first.** It is kept with its ends in alphabetical order, so answers can show them swapped. Sending it again as one-way, or the reverse, replaces it.
- **A link counts from its `since` date to its `until` date,** including both. Days are in UTC unless `GRAPH_TIME_ZONE` is set, as a container can't tell where it is.
- **A question is refused if `follow` has a type that isn't on the list.** Otherwise a spelling mistake would look like a complete, empty answer.
- **Merging two types never loses a date or note silently.** If a source has the same link under both, and they differ, it is refused until the app says which to keep.
- **Each step of a route has every link between those two things,** so that friends who are also colleagues show as both. `connected` gives one route to each thing, and `route` gives up to 5, each through different things.
- **`find` matches whole words,** needs all of them in one name, and marks exact matches. It also finds a thing by its exact id, for those without a name, and lists things by label.
- **An unknown id in `not_through` is refused** with `404`, like any other.
- **An import is read and checked in full before anything changes,** so it needs memory for the whole file.

## Access

**These links can be personal, and by default there is no login.** As with the others, by default only this computer or the app can connect. An app with several users must check itself who can see what, before passing on a question.

**The optional key works as in the rest of the kit.** When `API_KEY` is set, every request except `GET /health` and the browser page must send `Authorization: Bearer YOUR_KEY`, or gets `401`. In the kit, that is `LOCAL_AI_API_KEY`, which all the tools share. A second one, `READ_API_KEY`, can only read. If it is the only one, nobody can make changes. Each request that it may use is marked as a read, and any other is refused, so a request added later is safe until someone marks it. Both cover every collection.

**Apps can have keys for only some collections.** `COLLECTION_KEYS` lists them, with what each can read or change. This is checked in one place, before a request runs, and a collection that a key doesn't cover answers the same whether or not it exists. The list is in the settings, not the database, so that local-search and local-graph can share it, and an export never has keys in it. It keeps apps and agents apart, not an app's own users.

## Fitting in with the kit

- **Address:** `http://local-graph:9875`. The others use 9876 to 9879, so this is the nearest free port. The kit's tests use 19875.
- **Built like the others:** TypeScript, Fastify and Vitest, with the same access rules, a page for trying it, and logs that never contain ids, names or notes.
- **Settings in the kit:** `GRAPH_COPIES`, `GRAPH_PORT` and `GRAPH_MEMORY_LIMIT`, like the other tools.
- **Backups matter.** Like local-search, this holds an app's data, and `docker compose down -v` would delete it. The README must say so, and show how to back up with an export.
- **With local-search:** get a list of ids here, then use it in a search `filter`. For "Any recalls affecting Acme's machines?", store each recall in local-search with a label such as `"machines": ["dishwasher-X200"]`, then search with `"filter": { "machines": [the ids from here] }`. A recall matches if it has any of them. Don't use the search's `ids` field, which takes document ids. A search returns 5 documents unless `limit` asks for more, up to 1,000, and says in `more` whether it left any out.
- **Small:** no model, and nothing to download.

## Not in the first version

- Finding links in text, or deciding that two names mean the same thing. The app supplies both.
- Working out new links from old ones, such as "a parent's parent is a grandparent".
- Asking about the past, such as "who worked here in 2020?". Dates only decide whether a link counts today.
- Rules about types, such as which kinds of thing one can join, or that one is the reverse of another.
- A query language, diagrams, scores or popularity rankings.
- Separate permissions for each user. Since 0.6.0, each app can have its own.

## What was not checked first

The first plan was to start with 20 real questions, then to compare it with existing tools, and to build it only if both showed a need. Both were skipped on 27 December 2026, because it is meant for other developers as well as our own apps, and the questions only measured one app. The 20 questions became a test of what was built.

So whether developers would choose it over these is still not known:

| Option | For | Against |
|---|---|---|
| **LiteGraph 10.4** (MIT) | Runs on SQLite with Docker. Web API, routes between things, whole-graph export, logins, and a connection for AI assistants | Its documentation shows GUIDs as ids, so apps would have to match them to their own. It describes no single request to replace a source, and no sign that a many-step answer was cut short. Much larger: its Docker setups add a dashboard and monitoring, and it starts with default passwords that must be changed |
| **A plain SQLite table** | Nothing to install, and quick | Each app writes its own route-finding, source updates and limits |
| **Neo4j Community** (GPL-3.0) | Well established, with a full query language | A new language to learn, and heavy for a small app |

Kuzu is left out because its repository is archived. LadybugDB (MIT) is active, but is a library to build into an app, not a service.

The LiteGraph row comes from its documentation, as it was on 27 December 2026. It hasn't been run.

## Testing

1. The examples in this document.
2. Small random sets of links, about 6,000 questions in all, checked against a deliberately simple version of the same questions.
3. Loops, very well-connected things, repeated links, shared names, ended links, deletions, failed updates and restarts.
4. Speed with 10,000, 100,000 and 1 million links, some of them very well connected.
5. 20 real questions, on a copy of an existing assistant's links, 28 December 2026. It answered 17 correctly. The other three were wrong or incomplete because of facts missing from the links, and in one case also because of how the test picked out trips.

## Still to decide

Whether that assistant uses it. It would need its own check on which agents can ask what.
