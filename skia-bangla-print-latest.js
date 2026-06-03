const express = require("express");
const cors = require("cors");
const net = require("net");
const { Canvas, FontLibrary } = require("skia-canvas");

const app = express();
app.use(cors({ origin: "*" }));
app.use(express.json());

// ================= CONFIG =================
const PRINTER_IP = "192.168.1.87";
const PRINTER_PORT = 9100;
const PRINTER_WIDTH = 576;
const WIDTH = 46;

// Load Bangla Font
FontLibrary.use("Bangla", "./NotoSansBengali-Regular.ttf");

// ================= ESC/POS =================
const ESC = Buffer.from([0x1b]);
const GS = Buffer.from([0x1d]);

const INIT = Buffer.concat([ESC, Buffer.from("@")]);
const ALIGN_LEFT = Buffer.concat([ESC, Buffer.from("a"), Buffer.from([0])]);
const ALIGN_CENTER = Buffer.concat([ESC, Buffer.from("a"), Buffer.from([1])]);
const ALIGN_RIGHT = Buffer.concat([ESC, Buffer.from("a"), Buffer.from([2])]);
const BOLD_ON = Buffer.concat([ESC, Buffer.from("E"), Buffer.from([1])]);
const BOLD_OFF = Buffer.concat([ESC, Buffer.from("E"), Buffer.from([0])]);
const REVERSE_ON = Buffer.concat([GS, Buffer.from("B"), Buffer.from([1])]);
const REVERSE_OFF = Buffer.concat([GS, Buffer.from("B"), Buffer.from([0])]);
const CUT = Buffer.concat([GS, Buffer.from("V"), Buffer.from([0])]);

const TXT_SIZE = (n) => Buffer.concat([GS, Buffer.from("!"), Buffer.from([n])]);
const SIZE_NORMAL = TXT_SIZE(0x00);
const SIZE_DOUBLE = TXT_SIZE(0x11); // 2x width, 2x height
const SIZE_WIDE = TXT_SIZE(0x10); // 2x width
const SIZE_TALL = TXT_SIZE(0x01); // 2x height
const SIZE_BIG = TXT_SIZE(0x22); // 3x

const FEED = (n = 1) => Buffer.from("\n".repeat(n));
const HR = "-".repeat(WIDTH) + "\n";
const HR_DOTTED = ".".repeat(WIDTH) + "\n";

// ================= HELPERS =================
function line(left, right = "", width = WIDTH) {
  left = String(left);
  right = String(right);
  left = left.slice(0, width - right.length);
  return left.padEnd(width - right.length) + right + "\n";
}

function formatColumns(columns, widths, aligns) {
  return columns
    .map((text, i) => {
      text = String(text);

      if (text.length > widths[i]) {
        text = text.slice(0, widths[i]);
      }

      if (aligns[i] === "right") {
        return text.padStart(widths[i]);
      }

      if (aligns[i] === "center") {
        const left = Math.floor((widths[i] - text.length) / 2);
        const right = widths[i] - text.length - left;
        return " ".repeat(left) + text + " ".repeat(right);
      }

      return text.padEnd(widths[i]); // left align
    })
    .join("");
}

const getCurrentDateTime = () => {
  const now = new Date();
  return {
    date: now.toLocaleDateString("en-GB"),
    time: now.toLocaleTimeString("en-GB"),
  };
};

function sendToPrinter(buffer) {
  return new Promise((resolve, reject) => {
    const client = new net.Socket();
    let finished = false;

    client.connect(PRINTER_PORT, PRINTER_IP, () => {
      client.write(buffer);
      client.end();
    });

    client.on("close", () => {
      if (!finished) {
        finished = true;
        resolve();
      }
    });

    client.on("error", (err) => {
      if (!finished) {
        finished = true;
        reject(err);
      }
    });

    setTimeout(() => {
      if (!finished) {
        finished = true;
        client.destroy();
        reject(new Error("Printer timeout"));
      }
    }, 10000);
  });
}

// ================= IMAGE CONVERSION =================
function canvasToEscPosImage(canvas) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  const img = ctx.getImageData(0, 0, width, height).data;

  const bytesPerRow = Math.ceil(width / 8);
  const imageBuffer = Buffer.alloc(bytesPerRow * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const gray = (img[i] + img[i + 1] + img[i + 2]) / 3;
      if (gray < 128)
        imageBuffer[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }

  return Buffer.concat([
    GS,
    Buffer.from("v0"),
    Buffer.from([0]),
    Buffer.from([bytesPerRow & 0xff, bytesPerRow >> 8]),
    Buffer.from([height & 0xff, height >> 8]),
    imageBuffer,
  ]);
}

// ================= TEXT RENDER ENGINE =================
// function renderTextBlock(lines = [], fontSize = 22) {
//   const lineHeight = fontSize + 8;
//   const height = lines.length * lineHeight + 20;
// const canvas = new Canvas(PRINTER_WIDTH, height);
//   const ctx = canvas.getContext("2d");

//   ctx.fillStyle = "white";
//   ctx.fillRect(0, 0, canvas.width, canvas.height);

//   ctx.fillStyle = "black";
//   ctx.font = `${fontSize}px Bangla`;

//   let y = lineHeight;
//   lines.forEach((text) => {
//     ctx.fillText(text, 10, y);
//     y += lineHeight;
//   });

//   return canvasToEscPosImage(canvas);
// }

async function renderTextBlock(lines = [], options = {}) {
  const lineHeight = options.lineHeight || 40;
  const fontSize = options.fontSize || 28;

  const height = lines.length * lineHeight + 20;
  const canvas = new Canvas(PRINTER_WIDTH, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "black";
  ctx.font = `${fontSize}px Bangla`;
  ctx.textBaseline = "top";

  lines.forEach((text, i) => {
    ctx.fillText(text, 10, i * lineHeight);
  });

  return canvasToEscPosImage(canvas);
}

// ================= RENDERERS =================
async function renderCustomerName(name, phone) {
  return renderTextBlock([`Customer: ${name || ""} (${phone || ""})`], {
    fontSize: 24,
  });
}

async function renderItems(items = []) {
  const lines = ["Items   Qty   Amount"];
  for (const item of items) {
    const parts = item.product.name.split("/");
    lines.push(parts[0]?.trim() || parts[1]?.trim());
    lines.push(
      `${item.variation.variation}  ${item.qty}x${Math.floor(item.rate)}  ${Math.floor(item.sub_total)}Tk`,
    );
    lines.push("--------------------------------");
  }
  return renderTextBlock(lines);
}

// ================= KOT RENDERER =================
async function renderKotItems(items = []) {
  const lineHeight = 45;
  const fontSize = 28;
  
  // Calculate height based on 3 lines per item (Name, Variant/Qty, Separator) + Header
  const totalLines = 2 + (items.length * 3);
  const height = totalLines * lineHeight;
  
  const canvas = new Canvas(PRINTER_WIDTH, height);
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Text Settings
  ctx.fillStyle = "black";
  ctx.font = `bold ${fontSize}px Bangla`;
  ctx.textBaseline = "top";

  let y = 10;

  // --- DRAW HEADER ---
  ctx.fillText("Item", 0, y);
  ctx.fillText("Variant", 280, y); // Positioned in the middle
  ctx.textAlign = "right";
  ctx.fillText("Qty", PRINTER_WIDTH, y); // Flushed to the right edge
  
  y += lineHeight;
  ctx.textAlign = "left"; // Reset to left for body
  
  // Draw a manual line
  ctx.fillRect(0, y, PRINTER_WIDTH, 2); 
  y += 15;

  // --- DRAW ITEMS ---
  ctx.font = `${fontSize}px Bangla`;
  for (const item of items) {
    const parts = item.product?.name?.split("/") || [];
    const name = parts[0]?.trim() || parts[1]?.trim() || "";
    const deleted = item?.isDeleted ? " (DELETED)" : "";

    // Line 1: Item Name
    ctx.font = `bold ${fontSize}px Bangla`;
    ctx.fillText(`${name}${deleted}`, 0, y);
    y += lineHeight;

    // Line 2: Variant & Qty
    ctx.font = `${fontSize}px Bangla`;
    ctx.fillText(item.variation?.variation || "-", 20, y); // Slight indent for variant
    
    ctx.textAlign = "right";
    ctx.fillText(String(item.qty || 0), PRINTER_WIDTH, y);
    ctx.textAlign = "left";
    y += lineHeight;

    // Line 3: Separator
    ctx.strokeStyle = "#000";
    ctx.setLineDash([5, 5]); // Dashed line effect
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(PRINTER_WIDTH, y);
    ctx.stroke();
    y += 20;
  }

  return canvasToEscPosImage(canvas);
}

// ================= ROUTES =================
app.get("/health", (_, res) => res.json({ success: true }));

// ---------------- PRINT KOT ----------------
app.post("/print-kot", async (req, res) => {
  try {
    const data = req.body || {};
    const currentTime = getCurrentDateTime();
    const buffers = [];

    buffers.push(
      INIT,
      Buffer.from("Line Start \n"),
      FEED(2),
    );

    // buffers.push(
    //   ALIGN_CENTER,
    //   BOLD_ON,
    //   Buffer.from("Kitchen Order Ticket (KOT)\n"),
    //   BOLD_OFF,
    //   ALIGN_LEFT,
    //   Buffer.from(HR),
    //   FEED(),
    //   Buffer.from(
    //     line(`Type: ${data.orderType || ""}`, `Waiter: ${data.waiter || ""}`),
    //   ),
    //   Buffer.from(
    //     line(
    //       `Table No: ${data.table_id || ""}`,
    //       `Token No: ${data.token || ""}`,
    //     ),
    //   ),
    //   FEED(),
    //   Buffer.from(HR),
    // );

    // Render items using Skia
    buffers.push(await renderKotItems(data.items || []));

    // Optional note
    // if (data.order_note) {
    //   buffers.push(
    //     FEED(),
    //     Buffer.from(HR),
    //     Buffer.from(`Note: ${data.order_note}\n`),
    //     Buffer.from(HR),
    //     FEED(),
    //   );
    // }

    // buffers.push(
    //   Buffer.from(HR),
    //   Buffer.from(
    //     line(`Order ID: ${data.id || ""}`, `Order By: ${data.action_id || ""}`),
    //   ),
    //   Buffer.from(
    //     line(`Date: ${currentTime.date}`, `Time: ${currentTime.time}`),
    //   ),
    //   Buffer.from(HR),
    //   FEED(3),
    //   CUT,
    // );

    buffers.push(
      FEED(),
      Buffer.from("Line ends \n"),
      FEED(5),
      // CUT,
    );

    await sendToPrinter(Buffer.concat(buffers));
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/print-invoice", async (req, res) => {
  try {
    const data = req.body || {};
    const currentTime = getCurrentDateTime();
    const buffers = [];

    buffers.push(
      INIT,
      Buffer.from("Line starts\n"),
      Buffer.from(HR),
      FEED(),
    );
    // buffers.push(
    //   INIT,
    //   ALIGN_CENTER,
    //   BOLD_ON,
    //   SIZE_DOUBLE,
    //   Buffer.from("Food Garden\n"),
    //   SIZE_NORMAL,
    //   BOLD_OFF,
    //   ALIGN_LEFT,
    //   Buffer.from(HR),
    // );

    buffers.push(
      await renderCustomerName(data.customer?.name, data.customer?.phone),
    );

    // buffers.push(
    //   Buffer.from(
    //     line(`Date: ${currentTime.date}`, `Time: ${currentTime.time}`),
    //   ),
    //   FEED(),
    // );

    // buffers.push(await renderItems(data.items));

    // buffers.push(
    //   Buffer.from(HR),
    //   Buffer.from(
    //     line("Grand Total", `${Math.floor(data.final_receivable || 0)}Tk`),
    //   ),
    //   FEED(3),
    //   CUT,
    // );

    buffers.push(
      Buffer.from("Line ends\n"),
      FEED(4),
      // CUT,
    );

    await sendToPrinter(Buffer.concat(buffers));
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.listen(3001, () =>
  console.log("Skia Bangla Printer Server running on port 3001"),
);
