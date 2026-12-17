const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const mysql = require("mysql2");
require("dotenv").config();

const app = express();
const root = path.resolve(__dirname, "..");
const hosted = process.env.NODE_ENV === "production" || Boolean(process.env.RENDER);
if (hosted) {
    for (const key of ["DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME", "RECEIPT_SECRET"]) {
        if (!process.env[key]) throw new Error(`Missing hosting setting: ${key}`);
    }
    if (Buffer.byteLength(process.env.RECEIPT_SECRET) < 32) {
        throw new Error("Use at least 32 random bytes for RECEIPT_SECRET.");
    }
}

const certificate = process.env.DB_CA_CERT?.trim().replace(/\\n/g, "\n");
const db = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3307),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "excellence_school",
    ssl: (hosted || certificate) ? { rejectUnauthorized: true, verifyIdentity: true, ca: certificate || undefined } : undefined,
    dateStrings: ["DATE"],
    connectionLimit: 4
});

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.locals.receiptSecret = process.env.RECEIPT_SECRET || crypto.randomBytes(32);
app.use("/api/admissions", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    req.db = db;
    next();
}, require("./routes/admissions"));

let lastDatabaseStatus;
app.get("/healthz", (req, res) => {
    db.query("SELECT id FROM admissions LIMIT 1", error => {
        const status = error ? (error.code || "UNKNOWN_DATABASE_ERROR") : "OK";
        if (status !== lastDatabaseStatus) {
            if (error) {
                console.error("Admissions database health check failed:", status);
            } else {
                console.info("Admissions database health check passed.");
            }
            lastDatabaseStatus = status;
        }
        res.status(error ? 503 : 200).send(error ? "Database unavailable" : "OK");
    });
});

for (const directory of ["assets", "images"]) {
    app.use("/" + directory, express.static(path.join(root, directory)));
}
const pages = ["index", "about", "academics", "admissions", "contact", "gallery", "news", "receipt", "staff"];
app.get("/", (req, res) => res.sendFile("index.html", { root }));
for (const page of pages) {
    app.get("/" + page + ".html", (req, res) => res.sendFile(page + ".html", { root }));
}

const port = Number(process.env.PORT || 3000);
app.listen(port, hosted ? "0.0.0.0" : undefined, () => {
    console.log(`Excellence School listening on port ${port}`);
});
