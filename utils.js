const net = require("net");

// ================= CONFIG =================
const PRINTER_IP = "192.168.1.87";
const PRINTER_PORT = 9100;
const WIDTH = 42;

// ================= ESC/POS =================
const ESC = Buffer.from([0x1b]);
const GS = Buffer.from([0x1d]);

const INIT = Buffer.concat([ESC, Buffer.from("@")]);
const ALIGN_CENTER = Buffer.concat([ESC, Buffer.from("a"), Buffer.from([1])]);
const ALIGN_LEFT = Buffer.concat([ESC, Buffer.from("a"), Buffer.from([0])]);
const BOLD_ON = Buffer.concat([ESC, Buffer.from("E"), Buffer.from([1])]);
const BOLD_OFF = Buffer.concat([ESC, Buffer.from("E"), Buffer.from([0])]);
const CUT_FULL = Buffer.concat([GS, Buffer.from("V"), Buffer.from([0])]);

const FEED = (n = 1) => Buffer.from("\n".repeat(n));
const HR = "-".repeat(WIDTH) + "\n";

// ================= HELPERS =================
function line(left, right = "", width = WIDTH) {
  left = left.slice(0, width - right.length);
  return left.padEnd(width - right.length) + right + "\n";
}

function threeColumnLine(col1, col2, col3) {
  const col1Width = 18;
  const col2Width = 14;
  const col3Width = 10;

  const part1 = col1.slice(0, col1Width).padEnd(col1Width);
  const part2 = col2.slice(0, col2Width).padEnd(col2Width);
  const part3 = col3.slice(0, col3Width).padStart(col3Width);

  return part1 + part2 + part3 + "\n";
}

function getTranslationReadyText(text = "") {
  const parts = text.split("/");
  return {
    bn: parts[0]?.trim() || "",
    en: parts[1]?.trim() || "",
  };
}

// ================= SOCKET PRINT =================
function sendToPrinter(buffer) {
  return new Promise((resolve, reject) => {
    const client = new net.Socket();

    client.connect(PRINTER_PORT, PRINTER_IP, () => {
      client.write(buffer);
      client.end();
    });

    client.on("end", resolve);
    client.on("error", reject);

    setTimeout(() => {
      client.destroy();
      reject(new Error("Printer timeout"));
    }, 10000);
  });
}

// ================= KOT BUILDER =================
function buildKOTReceipt(data) {
  const lines = [INIT, ALIGN_CENTER, BOLD_ON];

  lines.push(Buffer.from("Kitchen Order Ticket (KOT)\n"));
  lines.push(BOLD_OFF, FEED());

  lines.push(ALIGN_LEFT);
  lines.push(Buffer.from(line(`Type: ${data.orderType}`, `Waiter: ${data.waiter || "N/A"}`)));
  lines.push(Buffer.from(line(`Table: ${data.table_id ?? "—"}`, `Token: ${data.token ?? "—"}`)));
  lines.push(FEED(), Buffer.from(HR));

  lines.push(BOLD_ON);
  lines.push(Buffer.from(threeColumnLine("Item", "Variant", "Qty")));
  lines.push(BOLD_OFF, Buffer.from(HR));

  data.items.forEach((item) => {
    const { en, bn } = getTranslationReadyText(item?.product_name);
    const name = en || bn || "Unknown";
    const variant = item?.variation?.variation || "—";
    const qty = `${item?.qty}`;

    lines.push(Buffer.from(threeColumnLine(name, variant, qty)));
  });

  const now = new Date();

  lines.push(
    Buffer.from(HR),
    FEED(),
    Buffer.from(line(`Order ID: ${data.id ?? "—"}`, `Token: ${data.token ?? ""}`)),
    Buffer.from(
      line(
        `Date: ${now.toLocaleDateString("en-GB")}`,
        `Time: ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
      )
    ),
    FEED(4),
    CUT_FULL
  );

  return Buffer.concat(lines);
}

// ================= INVOICE BUILDER =================
function buildInvoiceReceipt(inv) {
  const lines = [INIT, ALIGN_CENTER, BOLD_ON];

  lines.push(Buffer.from("Food Garden\n"));
  lines.push(BOLD_OFF, FEED());

  lines.push(Buffer.from("Jhuadanga, Satkhira Sadar\n"));
  lines.push(Buffer.from("Mobile: 01974619293\n"));
  lines.push(Buffer.from("www.foodgardencafe.com\n"));
  lines.push(FEED(2));

  lines.push(ALIGN_LEFT);
  lines.push(Buffer.from(HR));

  lines.push(
    Buffer.from(
      `Customer: ${inv.customer?.name ?? "N/A"} (${inv.customer?.phone ?? "N/A"})\n`
    )
  );

  const d = new Date(inv.created_at ?? Date.now());

  lines.push(
    Buffer.from(`Date: ${d.toLocaleDateString()}\n`),
    Buffer.from(`Time: ${d.toLocaleTimeString()}\n`),
    Buffer.from(HR)
  );

  lines.push(BOLD_ON);
  lines.push(Buffer.from(line("Items", "Qty x Price  Amount")));
  lines.push(BOLD_OFF, Buffer.from(HR));

  inv.items.forEach((item) => {
    const { en, bn } = getTranslationReadyText(item?.product?.name);
    const name = en || bn || "Unknown";
    const variant = item?.variation?.variation ?? "";
    const qty = item?.qty ?? 0;
    const price = Number(item?.rate ?? 0).toFixed(0);
    const total = Number(item?.sub_total ?? 0).toFixed(0);

    const rightContent = `${qty}x${price}    ${total}Tk`;

    lines.push(Buffer.from(line(name, rightContent)));

    if (variant) {
      lines.push(Buffer.from(line(`  (${variant})`, "")));
    }

    lines.push(Buffer.from(HR));
  });

  lines.push(FEED(4), CUT_FULL);

  return Buffer.concat(lines);
}

module.exports = {
  sendToPrinter,
  buildKOTReceipt,
  buildInvoiceReceipt,
};
