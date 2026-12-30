# Changelog

## 0.9.0

- **Answers say if links lead further than you asked.** `connected` has `more_steps`, which is `true` if there are things more steps away. Before, `"complete": true` with the default of one step could look like everything there is. `route` has it too, when it finds no route. `complete` means the same as before.
- **If other devices can connect, the service now needs a key to start.** That is with `BIND_ADDRESS=0.0.0.0`, and the new `docker-compose.yml`. To let anyone who can connect do everything, as before, set `API_KEY=open`.
- Without a key, the log now says so if other devices may be able to connect.
- In [local-ai-kit](https://github.com/vinnyvinnyvinny/local-ai-kit), a main key that was left empty no longer turns off the shared one. Only `open` does.

## 0.8.0

- **`APP_KEYS`, the old name of `COLLECTION_KEYS`, no longer works.** If you still use it, the service doesn't start, and the log says what to rename. Only 0.6.0 ever used that name on its own.

## 0.7.0

- `APP_KEYS` is now called `COLLECTION_KEYS`, as it says what the keys open. The old name still works. With Docker, download the new `docker-compose.yml` before using the new name: older ones don't pass it on, which can leave the service open.
- A list that local-graph and local-search share can now give an app different access in each: `graph/recipes:read` only counts in local-graph, and `search/recipes:write` only in local-search. Without either, it counts in both, as before.

## 0.6.0

- Keys that only open some collections. `APP_KEYS` lists your apps, each with its own key and the collections it can read or change: see [Keys for some collections](README.md#keys-for-some-collections). With Docker, download the new `docker-compose.yml`: older ones don't pass it on.
- With such a key, `GET /collections` lists only what it can read, `GET /access` says what it can use, and anything else answers `403`, with the new code `collection_not_allowed`. The other keys work as before.
- The log names the app whose request was slow or refused.

## 0.5.0

- In [local-ai-kit](https://github.com/vinnyvinnyvinny/local-ai-kit), the keys that all the tools share now work here even if this tool has its own. Before, its own replaced them. Outside the kit, nothing changes.

## 0.4.0

- `READ_API_KEY` now works without `API_KEY`. Every request then needs it, and nobody can make changes. Before, the service refused to start.

## 0.3.0

- An optional read-only key. Set `READ_API_KEY` as well as `API_KEY`, and give it to apps that should only read. With Docker, download the new `docker-compose.yml`: older ones don't pass it on. `GET /access` says which kind of key was sent.
- The browser page shows what is stored: every link and thing, and a map of them. Links can be picked by type, source or dates.
- New requests for the same: `links/list` and `things/list`. See [API.md](API.md#looking-at-what-is-stored).

## 0.2.0

- Errors have a fixed `code` as well as a message.
- Requests that say they are JSON but are empty, such as deletes from some HTTP helpers, are no longer refused for that.

## 0.1.0

First version.

- Store links between things, from several sources, and replace a source in one step.
- A list of the types of link each collection allows. Others are refused, unless a request says to add them. Types can be renamed and merged.
- Ask what is connected to a thing, how two things are connected, and what things have in common. Every answer says whether it is complete.
- Names and labels for things, and finding them by either.
- Export and import, an optional API key, and a browser page that can do everything the API can.
- Dates on links, in a time zone you choose.
