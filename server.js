const express = require("express");
const cors = require("cors");
const net = require("net");
const { createCanvas, registerFont } = require("canvas");
const puppeteer = require("puppeteer");

const app = express();
app.use(cors({ origin: "*" }));
app.use(express.json());

// ================= CONFIG =================
const PRINTER_IP = "192.168.1.87";
const PRINTER_PORT = 9100;
const WIDTH = 46; // characters
const PRINTER_WIDTH = 384; // pixels (58mm)
// const PRINTER_WIDTH = 576; // pixels (58mm)

registerFont("./NotoSansBengali-Regular.ttf", { family: "Bangla" });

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

const TXT_SIZE = n => Buffer.from([0x1d, 0x21, n]);
const SIZE_NORMAL = TXT_SIZE(0x00);
const SIZE_DOUBLE = TXT_SIZE(0x11); // 2x width, 2x height
const SIZE_WIDE = TXT_SIZE(0x10); // 2x width
const SIZE_TALL = TXT_SIZE(0x01); // 2x height
const SIZE_BIG = TXT_SIZE(0x22); // 3x

// LINE SPEACING FOR EXTRA SPACE
const LINE_SPACE_RESET = Buffer.from([0x1b, 0x33, 48]);
const LINE_SPACE_HALF = Buffer.from([0x1b, 0x33, 24]);
const LINE_SPACE_DOUBLE = Buffer.from([0x1b, 0x33, 72]);
const LINE_SPACE = (n) => Buffer.from([0x1b, 0x33, n]);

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
  return columns.map((text, i) => {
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
  }).join("");
}

// ================= SOCKET =================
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

// ================= IMAGE (BANGla) =================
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
      if (gray < 128) {
        imageBuffer[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
      }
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

// // ================= Bangla Block Renderer =================
// function renderBanglaLines(lines, fontSize = 22) {
//   const lineHeight = fontSize + 8;
//   const height = lines.length * lineHeight + 20;

//   const canvas = createCanvas(PRINTER_WIDTH, height);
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


// function renderItmHeader(fontSize = 28) {
//   // const LINE_GAP = 14;
//   const LINE_GAP = 6;
//   const LINE_HEIGHT = fontSize + LINE_GAP;
//   const BLOCK_HEIGHT = LINE_HEIGHT * 3.5;
//   const PRINTER_INNER_WIDTH = 576; // pixels (58mm)

//   const height = Math.ceil(1 * BLOCK_HEIGHT + 30);
//   const canvas = createCanvas(PRINTER_INNER_WIDTH, height);
//   const ctx = canvas.getContext("2d");

//   let y = 10;
//   // 🔹 Thick dashed separator (FULL WIDTH)
//     ctx.textAlign = "left";
//     const dashChar = "╌";
//     ctx.font = `${fontSize + 4}px Bangla`; // separator slightly thicker
//     const dashWidth = ctx.measureText(dashChar).width;
//     const dashCount = Math.ceil(PRINTER_INNER_WIDTH / dashWidth);
//     ctx.fillText(dashChar.repeat(dashCount), 0, y);

//   // restore font
//   ctx.font = `${fontSize}px Bangla`;
//   y += LINE_HEIGHT/2;

//   // Background
//   ctx.fillStyle = "white";
//   ctx.fillRect(0, 0, canvas.width, canvas.height);

//   // Text settings
//   ctx.fillStyle = "black";
//   ctx.font = `${fontSize}px Bangla`;
//   ctx.textBaseline = "top";

//   // Padding (VERY IMPORTANT for printers)
//   const PADDING_LEFT = 4;
//   const PADDING_RIGHT = 6;

//   // Column positions (pixel based)
//   const COL_QTY_CENTER = PRINTER_INNER_WIDTH * 0.68;
//   const COL_TOTAL_RIGHT = PRINTER_INNER_WIDTH - PADDING_RIGHT;

//   // Fake bold helper
//   const drawBoldText = (text, x, y) => {
//     ctx.fillText(text, x, y);
//     ctx.fillText(text, x + 1, y); // 1px offset = bold feel
//   };
//     // 🔹 Items (left)
//     ctx.textAlign = "left";
//     ctx.fillText("Items", PADDING_LEFT, y);

//     // 🔹 Qty × Rate (center)
//     ctx.textAlign = "center";
//     ctx.fillText("Qty", COL_QTY_CENTER, y);

//     // 🔹 Amount (right)
//     ctx.textAlign = "right";
//     drawBoldText("Amount", COL_TOTAL_RIGHT, y);

//     y += LINE_HEIGHT;

//     // 🔹 Thick dashed separator (FULL WIDTH)
//     ctx.textAlign = "left";
//     ctx.font = `${fontSize + 4}px Bangla`; // separator slightly thicker
//     ctx.fillText(dashChar.repeat(dashCount), 0, y);

//     // restore font
//     ctx.font = `${fontSize}px Bangla`;

//     y += LINE_HEIGHT;
//   return canvasToEscPosImage(canvas);
// }

function renderItmHeader(fontSize = 28) {
  const LINE_GAP = 6;
  const LINE_HEIGHT = fontSize + LINE_GAP;
  const BLOCK_HEIGHT = LINE_HEIGHT * 2.3;
  const PRINTER_INNER_WIDTH = 576; // 58mm

  const height = BLOCK_HEIGHT;
  const canvas = createCanvas(PRINTER_INNER_WIDTH, height);
  const ctx = canvas.getContext("2d");

  // ==============================
  // 1️⃣ BACKGROUND (ALWAYS FIRST)
  // ==============================
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // ==============================
  // 2️⃣ TEXT BASE STYLE
  // ==============================
  ctx.fillStyle = "black";
  ctx.font = `${fontSize}px Bangla`;
  ctx.textBaseline = "top";

  const PADDING_LEFT = 4;
  const PADDING_RIGHT = 6;

  const COL_QTY_CENTER = PRINTER_INNER_WIDTH * 0.68;
  const COL_TOTAL_RIGHT = PRINTER_INNER_WIDTH - PADDING_RIGHT;

  const dashChar = "╌";
  ctx.font = `${fontSize + 4}px Bangla`;
  const dashWidth = ctx.measureText(dashChar).width;
  const dashCount = Math.ceil(PRINTER_INNER_WIDTH / dashWidth);

  let y = 6;

  // ==============================
  // 3️⃣ TOP DASH SEPARATOR ✅
  // ==============================
  ctx.textAlign = "left";
  ctx.fillText(dashChar.repeat(dashCount), 0, y);

  ctx.font = `${fontSize}px Bangla`;
  y += LINE_HEIGHT/2 + 6;

  // ==============================
  // 4️⃣ HEADER TEXT
  // ==============================
  ctx.textAlign = "left";
  ctx.fillText("Items", PADDING_LEFT, y);

  ctx.textAlign = "center";
  ctx.fillText("Qty", COL_QTY_CENTER, y);

  ctx.textAlign = "right";
  ctx.fillText("Amount", COL_TOTAL_RIGHT, y);

  y += LINE_HEIGHT/2 + 6;

  // ==============================
  // 5️⃣ BOTTOM DASH SEPARATOR ✅
  // ==============================
  ctx.textAlign = "left";
  ctx.font = `${fontSize + 4}px Bangla`;
  ctx.fillText(dashChar.repeat(dashCount), 0, y);

  // ==============================
  return canvasToEscPosImage(canvas);
}


async function renderBanglaBlockHTML(htmlContent, width = 576) {
  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const page = await browser.newPage();

  await page.setViewport({
    width,
    height: 1000,
    deviceScaleFactor: 1,
  });

  await page.setContent(`
    <html>
    <head>
      <style>
        @font-face {
          font-family: 'Bangla';
          src: url('file://${process.cwd()}/NotoSansBengali-Regular.ttf');
        }

        body {
          margin: 0;
          padding: 10px;
          font-family: 'Bangla';
          font-size: 28px;
          color: black;
        }

        .name {
          font-size: 26px;
        }
          .flex{
          display: flex;
            width: 100%;
            padding: 6px 0;
          }

          .heading{
           background:black;
           color:white;
          }

          .flex .title{
           flex:2;
          }

          .flex .qty{
           text-align: center;
            flex:1;
          }

          .flex .amount{
           text-align:right;
            flex:1;
          }

        .separator {
          border-bottom: 2px dashed black;
        }
      </style>
    </head>
    <body>
      ${htmlContent}
    </body>
    </html>
  `);



  const element = await page.$("body");
  const buffer = await element.screenshot({ omitBackground: false });

  await browser.close();

  const imgCanvas = createCanvas(width, 1000);
  const ctx = imgCanvas.getContext("2d");

  const img = await new Promise((resolve) => {
    const image = new (require("canvas").Image)();
    image.onload = () => resolve(image);
    image.src = buffer;
  });

  imgCanvas.height = img.height;
  ctx.drawImage(img, 0, 0);

  return canvasToEscPosImage(imgCanvas);
}


async function renderItems(items) {
  let html = `
  <div class="heading flex">
          <span class="title" >Items</span>
          <span class="qty" >Qty</span>
          <span class="amount" >Amount</span>
      </div>
  `;

  items.forEach(item => {
    html += `
      <div class="name">${item.product.name}</div>
      <div class="flex">
          <span class="title" >${item.variation.variation}</span>
          <span class="qty" >${item.qty}X${item.rate}</span>
          <span class="amount" >${parseInt(item.sub_total)} Tk</span>
      </div>
      <div class="separator"></div>
    `;
  });

  return await renderBanglaBlockHTML(html);
}



function renderBanglaLines(items, fontSize = 28) {
  // const LINE_GAP = 14;
  const LINE_GAP = 6;
  const LINE_HEIGHT = fontSize + LINE_GAP;
  const BLOCK_HEIGHT = LINE_HEIGHT * 3.5;
  const PRINTER_INNER_WIDTH = 576; // pixels (58mm)

  const height = Math.ceil(items.length * BLOCK_HEIGHT + 30);
  const canvas = createCanvas(PRINTER_INNER_WIDTH, height);
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Text settings
  ctx.fillStyle = "black";
  ctx.font = `${fontSize}px Bangla`;
  ctx.textBaseline = "top";

  // Padding (VERY IMPORTANT for printers)
  const PADDING_LEFT = 4;
  const PADDING_RIGHT = 6;

  // Column positions (pixel based)
  const COL_QTY_CENTER = PRINTER_INNER_WIDTH * 0.68;
  const COL_TOTAL_RIGHT = PRINTER_INNER_WIDTH - PADDING_RIGHT;

  let y = 10;

  // Fake bold helper
  const drawBoldText = (text, x, y) => {
    ctx.fillText(text, x, y);
    ctx.fillText(text, x + 1, y); // 1px offset = bold feel
  };

  items.forEach(item => {
    const name = item.product.name;
    const variation = item.variation.variation;
    const qtyRate = `${item.qty} × ${parseInt(item.rate)}`;
    const total = `${parseInt(item.sub_total).toString()}TK`;

    // 🔹 Product Name (Bold)
    ctx.textAlign = "left";
    drawBoldText(name, PADDING_LEFT, y);
    y += LINE_HEIGHT;

    // 🔹 Variation (left)
    ctx.textAlign = "left";
    ctx.fillText(variation, PADDING_LEFT, y);

    // 🔹 Qty × Rate (center)
    ctx.textAlign = "center";
    ctx.fillText(qtyRate, COL_QTY_CENTER, y);

    // 🔹 Total (right)
    ctx.textAlign = "right";
    drawBoldText(total, COL_TOTAL_RIGHT, y);

    y += LINE_HEIGHT / 2;

    // 🔹 Thick dashed separator (FULL WIDTH)
    ctx.textAlign = "left";
    const dashChar = "╌";
    ctx.font = `${fontSize + 4}px Bangla`; // separator slightly thicker
    const dashWidth = ctx.measureText(dashChar).width;
    const dashCount = Math.ceil(PRINTER_INNER_WIDTH / dashWidth);

    ctx.fillText(dashChar.repeat(dashCount), 0, y);

    // restore font
    ctx.font = `${fontSize}px Bangla`;

    y += LINE_HEIGHT;
  });

  return canvasToEscPosImage(canvas);
}

// ================= KOT BUILDER =================
function buildKOTReceipt(data) {
  const buffers = [];

  buffers.push(
    INIT,
    ALIGN_CENTER,
    BOLD_ON,
    Buffer.from("Kitchen Order Ticket\n"),
    BOLD_OFF,
    FEED(),
    ALIGN_LEFT,
    Buffer.from(
      line(`Type: ${data.orderType}`, `Waiter: ${data.waiter || "N/A"}`),
    ),
    Buffer.from(
      line(`Table: ${data.table_id ?? "—"}`, `Token: ${data.token ?? "—"}`),
    ),
    FEED(),
    Buffer.from(HR),
  );

  // Items (Bangla-safe)
  const itemLines = [];
  data.items.forEach((item) => {
    const name = item.product_name || "Unknown";
    const variant = item?.variation?.variation || "";
    const qty = item.qty ?? 0;
    itemLines.push(`${name} (${variant})    Qty: ${qty}`);
  });

  buffers.push(renderBanglaLines(itemLines));

  buffers.push(
    FEED(),
    Buffer.from(HR),
    Buffer.from(`Order ID: ${data.id ?? "—"}\n`),
    FEED(4),
    CUT,
  );

  return Buffer.concat(buffers);
}

// ================= INVOICE BUILDER =================
function buildInvoiceReceipt(inv) {
  const buffers = [];

  buffers.push(
    INIT,
    ALIGN_CENTER,
    BOLD_ON,
    Buffer.from("Food Garden\n"),
    BOLD_OFF,
    FEED(),
    ALIGN_LEFT,
    Buffer.from(HR),
  );

  buffers.push(Buffer.from(`Customer: ${inv.customer?.name ?? "N/A"}\n`));
  buffers.push(Buffer.from(HR));

  // Items (Bangla-safe)
  const itemLines = [];
  inv.items.forEach((item) => {
    const name = item.product?.name || item.product_name || "Unknown";
    const variant = item?.variation?.variation || "";
    const qty = item.qty ?? 0;
    const price = Number(item.rate ?? 0).toFixed(0);
    const total = Number(item.sub_total ?? 0).toFixed(0);
    itemLines.push(`${name} (${variant})`);
    itemLines.push(`Qty: ${qty}  Rate: ${price}  Total: ${total} Tk`);
  });

  buffers.push(renderBanglaLines(itemLines));

  buffers.push(
    FEED(),
    Buffer.from(HR),
    Buffer.from(line("Subtotal", `${inv.receivable ?? 0} Tk`)),
    Buffer.from(line("Discount", `-${inv.discount ?? 0} Tk`)),
    Buffer.from(line("Delivery", `${inv.delivery_charge ?? 0} Tk`)),
    BOLD_ON,
    Buffer.from(line("Grand Total", `${inv.final_receivable ?? 0} Tk`)),
    BOLD_OFF,
    FEED(3),
    CUT,
  );

  return Buffer.concat(buffers);
}

// ================= ROUTES =================
app.get("/health", (_, res) => {
  res.json({ success: true });
});

app.get("/test-print", async (_, res) => {
  try {
    const buffers = [];
    const itemLines = [];
  const items = [
    {
        "product": {
            "name": "সেট Meal-২"
        },
        "variation": {
            "variation": "রেগুলার"
        },
        "qty": 4,
        "rate": "200",
        "sub_total": "800"
    },
    {
        "product": {
            "name": "Chicken বিরিয়ানি"
        },
        "variation": {
            "variation": "ইঞ্চি"
        },
        "qty": 5,
        "rate": "400",
        "sub_total": "2000"
    }
]


  // Restaurant heading text
  buffers.push(
    INIT,
    // ALIGN_CENTER,
    // BOLD_ON,
    // SIZE_DOUBLE,
    // Buffer.from("Food Garden\n"),
    // SIZE_NORMAL,
    // BOLD_OFF,
    // Buffer.from("Jhaudanga, Satkhira Bazar, Satkhira\n"),
    // Buffer.from("Mobile: 01974619293, 01713619293\n"),
    // Buffer.from("Website:www.foodgardencafe.com\n"),
    // FEED(),
    // ALIGN_LEFT,
    // Buffer.from(HR),
    // Buffer.from("Customer: Walk in customer\n"),
    // Buffer.from(
    //   line(`Date: 23-02-2026`, "Time: 10:39 AM"),
    // ),
    // Buffer.from("\n"),
  )


  // items heading text
  // buffers.push(
    // Buffer.from(HR),
    // BOLD_ON, 
    // Buffer.from(
    //   line("Subtotal", "270TK")
    // ),
    // BOLD_OFF,
    // Buffer.from(line("Discount", "(-) 0TK")),
    // Buffer.from(line("Delivery Charge", "(+) 0TK")),
    // Buffer.from(line("Previous Due", "(+) 0TK")),
    // Buffer.from(HR),
    // BOLD_ON,
    // Buffer.from(line("Grand Total", "270TK")),
    // BOLD_OFF,
    // Buffer.from(line("Total Paid", "270TK")),
    // Buffer.from(line("Total Due", "270TK")),
    // FEED(2),
    // Buffer.from(HR),
    // Buffer.from(line("Billing By: Akash", "Waiter: Akash")),
    // Buffer.from(line("Table No: Table - 9", "Order ID: 1843")),
    // Buffer.from(HR),
    // FEED(),
    // ALIGN_CENTER,
    // Buffer.from("Payment Status : Paid\n"),
    // FEED(1),
    // Buffer.from("QR Code will be here\n"),
    // FEED(1), 
    // Buffer.from("Make Bkash Payment ( Scan QR Code)\n"),
    // BOLD_ON,
    // Buffer.from("Bkash (Payment): 01713-619293\n"),
    // Buffer.from("Nagod (Send Money): 01740-133050\n"),
    // BOLD_OFF,
    // FEED(1),
    // );
  // buffers.push(renderItmHeader());
  // buffers.push(Buffer.from("Space cheaker after line\n"));
  // buffers.push(renderBanglaLines(items));
  buffers.push(await renderItems(items));

  buffers.push(
    // ALIGN_CENTER,
    // Buffer.from("End Line \n"),
    // Buffer.from(HR),
    // FEED(3),
    CUT
  )
  await sendToPrinter(Buffer.concat(buffers));
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
app.get("/print-space", async (_, res) => {
  try {
    const buffers = [];
  buffers.push(
    INIT,
    FEED(2),
    CUT
  );
  await sendToPrinter(Buffer.concat(buffers));
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/print-kot", async (req, res) => {
  try {
    await sendToPrinter(buildKOTReceipt(req.body));
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/print-invoice", async (req, res) => {
  try {
    await sendToPrinter(buildInvoiceReceipt(req.body));
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.listen(3001, () => {
  console.log("Hybrid Bangla Printer Server running on port 3001");
});
