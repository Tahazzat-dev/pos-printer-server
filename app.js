
// const express = require("express");
// const cors = require("cors");
// const net = require("net");

// const app = express();
// app.use(cors({origin:"https://food-garden-waiter-web-app.vercel.app"}));
// app.use(express.json());


// const getTranslationReadyText = (text) => {
//   const parts = text.split("/");
//   const nameObject = {
//     bn: parts[0]?.trim() || '',
//     en: parts[1]?.trim() || ''
//   };
//   return nameObject;
// }


// // ================= CONFIG =================
// const PRINTER_IP = "192.168.1.87";
// const PRINTER_PORT = 9100;
// const WIDTH = 42;

// // ================= ESC/POS =================
// const ESC = Buffer.from([0x1b]);
// const GS = Buffer.from([0x1d]);

// const INIT = Buffer.concat([ESC, Buffer.from("@")]);
// const ALIGN_CENTER = Buffer.concat([ESC, Buffer.from("a"), Buffer.from([1])]);
// const ALIGN_LEFT = Buffer.concat([ESC, Buffer.from("a"), Buffer.from([0])]);
// const BOLD_ON = Buffer.concat([ESC, Buffer.from("E"), Buffer.from([1])]);
// const BOLD_OFF = Buffer.concat([ESC, Buffer.from("E"), Buffer.from([0])]);
// const CUT_FULL = Buffer.concat([GS, Buffer.from("V"), Buffer.from([0])]);

// const FEED = (n = 1) => Buffer.from("\n".repeat(n));
// const HR = "-".repeat(WIDTH) + "\n";

// // ================= HELPERS =================
// function line(left, right = "", width = WIDTH) {
//   left = left.slice(0, width - right.length);
//   return left.padEnd(width - right.length) + right + "\n";
// }

// // ================= SOCKET PRINT =================
// function sendToPrinter(buffer) {
//   return new Promise((resolve, reject) => {
//     const client = new net.Socket();

//     client.connect(PRINTER_PORT, PRINTER_IP, () => {
//       client.write(buffer);
//       client.end();
//     });

//     client.on("end", resolve);
//     client.on("error", reject);

//     setTimeout(() => {
//       client.destroy();
//       reject(new Error("Printer timeout"));
//     }, 10000);
//   });
// }


// function threeColumnLine(col1, col2, col3, width = WIDTH) {
//   const col1Width = 18; // Space for Item name
//   const col2Width = 14; // Space for Variant
//   const col3Width = 10; // Space for Qty (Right aligned)

//   // Truncate and pad Column 1 & 2
//   const part1 = col1.slice(0, col1Width).padEnd(col1Width);
//   const part2 = col2.slice(0, col2Width).padEnd(col2Width);
  
//   // Right align Column 3
//   const part3 = col3.slice(0, col3Width).padStart(col3Width);

//   return part1 + part2 + part3 + "\n";
// }

// // ================= KOT BUILDER =================
// function buildKOTReceipt(data) {
//   const lines = [INIT, ALIGN_CENTER, BOLD_ON];

//   lines.push(Buffer.from("Kitchen Order Ticket (KOT)\n"));
//   lines.push(BOLD_OFF, FEED());

//   lines.push(ALIGN_LEFT);
//   lines.push(Buffer.from(line(`Type: ${data.orderType}`, `Waiter: ${data.waiter || "N/A"}`)));
//   lines.push(Buffer.from(line(`Table: ${data.table_id ?? "—"}`, `Token: ${data.token ?? "—"}`)));
//   lines.push(FEED(), Buffer.from(HR));

//   lines.push(BOLD_ON);

//   lines.push(Buffer.from(threeColumnLine("Item", "Variant", "Qty")));
// lines.push(BOLD_OFF, Buffer.from(HR));

// data.items.forEach((item) => {
//   const { en, bn } = getTranslationReadyText(item?.product_name);
//   const name = en || bn || "Unknown";
//   const variant = item?.variation?.variation || "—";
//   const qty = `${item?.qty}`;

//   // Use the helper for the Data row
//   lines.push(Buffer.from(threeColumnLine(name, variant, qty)));
// });

//   const now = new Date();

//   lines.push(
//     Buffer.from(HR),
//     FEED(),
//     Buffer.from(line(`Order ID: ${data.id ?? "—"}`, `Token: ${data.token ?? ""}`)),
//     Buffer.from(
//       line(
//         `Date: ${now.toLocaleDateString("en-GB")}`,
//         `Time: ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
//       )
//     ),
//     FEED(4),
//     CUT_FULL
//   );

//   return Buffer.concat(lines);
// }

// // ================= INVOICE BUILDER =================
// function buildInvoiceReceipt(inv) {
//   const lines = [INIT, ALIGN_CENTER, BOLD_ON];

//   lines.push(Buffer.from("Food Garden\n"));
//   lines.push(BOLD_OFF, FEED());

//   lines.push(Buffer.from("Jhuadanga, Satkhira Sadar\n"));
//   lines.push(Buffer.from("Mobile: 01974619293\n"));
//   lines.push(Buffer.from("www.foodgardencafe.com\n"));
//   lines.push(FEED(2));

//   lines.push(ALIGN_LEFT);
//   lines.push(Buffer.from(HR));

//   lines.push(
//     Buffer.from(
//       `Customer: ${inv.customer?.name ?? "N/A"} (${inv.customer?.phone ?? "N/A"})\n`
//     )
//   );

//   const d = new Date(inv.created_at ?? Date.now());

//   lines.push(
//     Buffer.from(`Date: ${d.toLocaleDateString()}\n`),
//     Buffer.from(`Time: ${d.toLocaleTimeString()}\n`),
//     Buffer.from(HR)
//   );

//   // Header
//   lines.push(BOLD_ON);
//   lines.push(
//     Buffer.from(
//       line("Items", "Qty x Price  Amount")
//     )
//   );
//   lines.push(BOLD_OFF, Buffer.from(HR));
// // Items
// inv.items.forEach((item) => {
//   const { en, bn } = getTranslationReadyText(item?.product?.name);
//   const name = en || bn || "Unknown";
//   const variant = item?.variation?.variation ?? "";
//   const qty = item?.qty ?? 0;
//   const price = Number(item?.rate ?? 0).toFixed(0);
//   const total = Number(item?.sub_total ?? 0).toFixed(0);

//   // 1. Prepare the price string (Right side)
//   const rightContent = `${qty}x${price}    ${total}Tk`;

//   // 2. Line 1: Main Product Name + Price details
//   // This ensures the price is right next to the product name, matching the header.
//   lines.push(Buffer.from(line(name, rightContent)));

//   // 3. Line 2: Variant (if it exists)
//   if (variant) {
//     // We add a little indentation (space) before the variant name
//     lines.push(Buffer.from(line(`  (${variant})`, "")));
//   }

//   // Separator after each item
//   lines.push(Buffer.from(HR));
// });

//   // Summary
//   const prevDue = inv.customer_id === 1 ? 0 : Number(inv.customer?.total_receivable ?? 0);
//   const grandTotal = prevDue + Number(inv.final_receivable ?? 0);

//   const addRow = (label, val) =>
//     lines.push(Buffer.from(line(label, `${Number(val).toFixed(0)} Tk`)));

//   addRow("Subtotal", inv.receivable ?? 0);
//   addRow("Discount", -(inv.discount ?? 0));
//   addRow("Delivery", inv.delivery_charge ?? 0);
//   addRow("Previous Due", prevDue);

//   lines.push(BOLD_ON);
//   addRow("Grand Total", grandTotal);
//   lines.push(BOLD_OFF);

//   lines.push(
//     FEED(),
//     Buffer.from(`Billing: ${inv.billingBy ?? "N/A"}  Waiter: ${inv.waiter?.fname ?? "N/A"}\n`),
//     Buffer.from(`Table: ${inv.table_id ?? "N/A"}  Order: ${inv.id ?? "—"}\n`),
//     FEED(),
//     ALIGN_CENTER,
//     Buffer.from(`Payment Status : ${inv.payment_status}\n`),
//     FEED(4),
//     CUT_FULL
//   );

//   return Buffer.concat(lines);
// }


// // ================= ROUTES =================
// app.get("/health", (_, res) =>
//   res.json({ success: true, message: "Server running" })
// );

// app.post("/print-kot", async (req, res) => {
//   try {
//     const body = req.body;
//     if (!body.orderType || !Array.isArray(body.items))
//       return res.status(400).json({ error: "Invalid KOT data" });

//     buildKOTReceipt(body)
//     await sendToPrinter(buildKOTReceipt(body));
//     res.json({ success: true });
//   } catch (e) {
//     res.status(500).json({ error: e.message });
//   }
// });

// app.post("/print-invoice", async (req, res) => {
//   try {
//     const invoice = req.body;
//     if (!invoice?.id || !Array.isArray(invoice?.items))
//       return res.status(400).json({ error: "Invalid invoice data" });

//     await sendToPrinter(buildInvoiceReceipt(invoice));
//     res.json({ success: true });
//   } catch (e) {
//     res.status(500).json({ error: e.message });
//   }
// });

// app.listen(3001, () =>
//   console.log("Printer server running on port 3001")
// );
