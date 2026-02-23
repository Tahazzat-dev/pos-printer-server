const express = require("express");
const router = express.Router();

const {
  buildKOTReceipt,
  buildInvoiceReceipt,
  sendToPrinter,
} = require("./utils");

// -------- PRINT KOT ----------
router.post("/print-kot", async (req, res) => {
  try {
    const body = req.body;

    if (!body.orderType || !Array.isArray(body.items)) {
      return res.status(400).json({ error: "Invalid KOT data" });
    }

    const buffer = buildKOTReceipt(body);
    await sendToPrinter(buffer);

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// -------- PRINT INVOICE ----------
router.post("/print-invoice", async (req, res) => {
  try {
    const invoice = req.body;

    if (!invoice?.id || !Array.isArray(invoice?.items)) {
      return res.status(400).json({ error: "Invalid invoice data" });
    }

    const buffer = buildInvoiceReceipt(invoice);
    await sendToPrinter(buffer);

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
