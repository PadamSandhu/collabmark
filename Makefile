.PHONY: install build test seed start clean

install:
	npm install --no-package-lock

build:
	npm run build

test:
	npm test


start:
	npm run build && npm start

clean:
	rm -rf dist dist-test coverage collabmark.sqlite
