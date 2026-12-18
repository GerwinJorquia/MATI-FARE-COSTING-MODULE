# AI Use Log

These entries record Copilot assistance used to extend this project during the current development session. Group members should verify the entries, add any AI use from earlier or later work, and be ready to explain the resulting code.

| # | AI assistance | Files/functions affected | Human review |
|---|---|---|---|
| 1 | Compared the existing fare application with the six project activities and identified the missing API, database, and login work. | Project structure, `README.md` | Verify each activity against the instructor's final brief. |
| 2 | Reviewed the MVC boundaries, retained the vanilla-JavaScript front end, and kept fare calculation free of state mutation. | `js/model.js`, `js/controller.js`, `js/views/` | Confirm the Model, Views, and Controller responsibilities are understood. |
| 3 | Added Express application setup and a MariaDB schema for users, sessions, and passenger transactions. | `server.js`, `server/db.js` | Review the schema and explain account-to-transaction ownership. |
| 4 | Implemented first-account setup, salted password hashing, login, logout, and expiring HttpOnly session cookies. | `server.js`, `/api/auth/*` routes | Test sign-in and explain why raw passwords are not stored. |
| 5 | Added authenticated REST endpoints with server-side validation and per-account transaction filtering. | `server.js`, `/api/transactions` routes | Check invalid-input handling and CRUD behavior. |
| 6 | Connected the MVC Model and Controller to the API, added migration for browser records, and preserved the old SQLite data with a MySQL import script. | `js/model.js`, `js/controller.js`, `scripts/migrate-sqlite-to-mysql.js` | Verify imported records and confirm the SQLite file remains as a backup. |
| 7 | Added first-run account setup and sign-in forms while keeping the main fare interface hidden until authenticated. | `index.html`, `js/views/AuthView.js`, `css/style.css` | Test both first-run and returning-user screens at desktop and mobile widths. |
| 8 | Documented installation, API routes, activity coverage, and added an API integration test. | `README.md`, `test/server.test.js`, `package.json` | Run `npm test`; complete activity tags on the group's actual milestone commits. |
| 9 | Added Commuter and PUV Operator registration, Commuter restrictions, and Admin approval/rejection of PUV requests. | `server.js`, `server/db.js`, `js/model.js`, `js/controller.js`, `js/views/AuthView.js`, `js/views/AdminView.js` | Register both roles, approve a PUV account as Admin, and check that commuters cannot access transaction records. |
| 10 | Added commuter point-to-point requests, first-claim operator processing, server-calculated fares, and private itemized receipts with the transparent fare schedule. | `index.html`, `js/controller.js`, `js/model.js`, `js/fareCalculations.js`, `js/matiLocations.js`, `js/views/`, `server.js`, `server/db.js`, `test/server.test.js` | Submit a commuter route, claim it as an approved operator, verify the receipt and fare breakdown, and check that another operator cannot claim or complete it. |
