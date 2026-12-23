# Solr configset for the Fortlet search

`fortlet/conf` is the configset of a Solr core for the full text search of the server
(`SEARCH_ENGINE=solr`). The server checks the schema name (`fortlet-search-1`) at start and reports a
core with another schema in its status.

- Solr 9.11 or later, with the extraction module (`SOLR_MODULES=extraction`).
- Text extraction from files needs a Tika server (Solr 9.11 no longer extracts in its own process).
  Its address is the system property `fortlet.tika.url`, default `http://tika:9998`. Tested with
  `apache/tika:3.2.3.0-full`; Tika 4 is not compatible with the Tika client of Solr 9.11.
- German (`*_de`) and English (`*_en`) text is stemmed; other locales and documents without one use
  `*_general`.

To create a core from it with the official image:

```sh
docker run -d --name solr -p 8983:8983 \
  -e SOLR_MODULES=extraction -e SOLR_OPTS=-Dfortlet.tika.url=http://tika:9998 \
  -v "$PWD/docker/solr/fortlet:/opt/solr/server/solr/configsets/fortlet:ro" \
  solr:9.11 solr-precreate fortlet /opt/solr/server/solr/configsets/fortlet
```

`docker compose --profile search up` starts Solr and Tika next to the server (see `docker-compose.yml`);
set `SEARCH_ENGINE=solr` to use them. The full description is in the operators' documentation.
