.PHONY: install build test seed start clean

install:
	npm install --no-package-lock

build:
	npm run build

test:
	npm test

seed:
	npm run build:test && node dist-test/scripts/seed.js

start:
	npm run build && npm start

clean:
	rm -rf dist dist-test coverage collabmark.sqlite
