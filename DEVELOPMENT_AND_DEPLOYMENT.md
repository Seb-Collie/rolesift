# Development and deployment

RoleSift uses a static HTML/CSS/JavaScript website, a Manifest V3 extension and a Node.js API. Node 22 is the repository runtime. The build prepares assets; it does not deploy them.

Start with the [local setup guide](docs/development/local-setup.md). It explains how to inspect the app and run fixture checks without loading cloud credentials, how extension packaging differs from using the installed extension, and how to run the database tests against a disposable local database.

- [Architecture and source map](docs/architecture/overview.md)
- [Verification evidence and limits](docs/testing/verification.md)
- [Product status](docs/product/status.md)
- [Available scripts](package.json)

Deployment configuration remains in [vercel.json](vercel.json) and [api/index.js](api/index.js). Hosted operation requires separate authentication, database, AI and billing configuration. A local build or passing fixture suite does not verify those settings. Production deployment, public checkout and Chrome Web Store publication are separate release decisions.

Use an isolated test environment for connected acceptance. Keep credentials out of Git and browser bundles, use synthetic data, and verify the target environment before any action that can change remote state or incur costs. This guide does not grant deployment permission.
