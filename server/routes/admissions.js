const { createHmac, timingSafeEqual } = require("node:crypto");
const express = require("express");

const router = express.Router();
const fields = ["first_name", "last_name", "date_of_birth", "gender", "class_applying_for",
    "guardian_name", "relationship", "phone", "email", "address"];
const limits = [100, 100, 10, 20, 20, 150, 50, 30, 150, 5000];
const insert = `INSERT INTO admissions (${fields.join(", ")}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
const select = `SELECT id, application_date, ${fields.join(", ")} FROM admissions WHERE id = ?`;

function receiptToken(req, id) {
    return createHmac("sha256", req.app.locals.receiptSecret)
        .update("school-receipt:" + id).digest("hex");
}

router.post("/", (req, res) => {
    const values = fields.map(name => {
        const value = req.body?.[name];
        return typeof value === "string" ? value.trim() : "";
    });
    if (values.some((value, i) => (!value && fields[i] !== "email") || value.length > limits[i])) {
        return res.status(400).json({ success: false, message: "Check the required application fields and their lengths." });
    }

    req.db.query(insert, values, (error, result) => {
        if (error) {
            console.error("Could not save admission:", error.code);
            return res.status(500).json({ success: false, message: "Failed to save admission application." });
        }
        res.status(201).json({
            success: true,
            message: "Admission application submitted successfully!",
            applicationId: result.insertId,
            receiptToken: receiptToken(req, result.insertId)
        });
    });
});

router.get("/:id", (req, res) => {
    const id = req.params.id;
    const token = (req.get("Authorization") || "").match(/^Bearer ([a-f0-9]{64})$/);
    if (!/^[1-9]\d{0,9}$/.test(id) || !token ||
        !timingSafeEqual(Buffer.from(token[1], "hex"), Buffer.from(receiptToken(req, id), "hex"))) {
        return res.status(403).json({ success: false, message: "Open the private receipt link issued after submission." });
    }

    req.db.query(select, [id], (error, rows) => {
        if (error) {
            console.error("Could not load receipt:", error.code);
            return res.status(500).json({ success: false, message: "Failed to retrieve application." });
        }
        if (!rows.length) return res.status(404).json({ success: false, message: "Application not found." });
        res.json({ success: true, application: rows[0] });
    });
});

module.exports = router;
