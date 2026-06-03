const express = require("express");
const cors = require("cors");
const net = require("net");
const { Canvas, FontLibrary, loadImage } = require("skia-canvas");

const app = express();
app.use((req, res, next) => {
    res.header(
        'Access-Control-Allow-Origin',
        'https://food-garden-waiter-web-app.vercel.app'
    );
    res.header(
        'Access-Control-Allow-Headers',
        'Origin, X-Requested-With, Content-Type, Accept, Authorization'
    );
    res.header(
        'Access-Control-Allow-Methods',
        'GET,POST,PUT,DELETE,OPTIONS'
    );

    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }

    next();
});
app.use(express.json());

// ================= CONFIG =================
const PRINTER_IP = "192.168.1.87";
const PRINTER_PORT = 9100;
const PRINTER_WIDTH = 556;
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
    }, 3000);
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
  const lineHeight = 45;
  const fontSize = 24;
  const totalLines = 2;
  const height = totalLines * lineHeight/2;
  
  const canvas = new Canvas(PRINTER_WIDTH, height);
  const ctx = canvas.getContext("2d");

  // 1. ADD THIS: Paint the background white
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, PRINTER_WIDTH, height);

  // 2. Set text color to black
  ctx.font = `${fontSize}px Bangla`;
  ctx.fillStyle = "black"; // Printer needs black to "ink" the paper
  
  let y = 30; // Increased y slightly so text isn't cut off at the top
  ctx.fillText(`Customer: ${name} (${phone})`, 0, y);
  
  return canvasToEscPosImage(canvas);
}

// render invoice items
// async function renderItems(items = []) {
//   const lines = ["Items   Qty   Amount"];
//   for (const item of items) {
//     const parts = item.product.name.split("/");
//     lines.push(parts[0]?.trim() || parts[1]?.trim());
//     lines.push(
//       `${item.variation.variation}  ${item.qty}x${Math.floor(item.rate)}  ${Math.floor(item.sub_total)}Tk`,
//     );
//     lines.push("--------------------------------");
//   }
//   return renderTextBlock(lines);
// }

async function renderItems(items = []) {
  const lineHeight = 42;
  const fontSize = 26;
  const headerHeight = lineHeight + 20; // Added some padding for the header
  const itemHeight = (lineHeight * 2) + 30; // 2 lines of text + separator space (6 + 2 + 20 + 2 buffer)

  // Calculate dynamic height more precisely
  const height = headerHeight + (items.length * itemHeight);
  
  const canvas = new Canvas(PRINTER_WIDTH, height);
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let y = 10;

  // --- DRAW HEADER ---
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, canvas.width, lineHeight + 8);
  ctx.fillStyle = "white";
  ctx.font = `bold ${fontSize}px Bangla`;
  ctx.textBaseline = "top";
  
  ctx.textAlign = "left";
  ctx.fillText("Items", 0, y);
  ctx.fillText("Qty", 300, y); 
  ctx.textAlign = "right";
  ctx.fillText("Amount", PRINTER_WIDTH, y);
  
  y += lineHeight + 20; // Move y past the header

  // --- DRAW ITEMS ---
  ctx.fillStyle = "black";
  for (const item of items) {
    const parts = item.product?.name?.split("/") || [];
    const name = parts[0]?.trim() || parts[1]?.trim() || "";
    
    // Row 1: Item Name
    ctx.textAlign = "left";
    ctx.font = `bold ${fontSize}px Bangla`;
    ctx.fillText(name, 0, y);
    y += lineHeight;

    // Row 2: Variation, Qty, and Subtotal
    ctx.font = `${fontSize}px Bangla`;
    ctx.fillText(item.variation?.variation || "-", 0, y); 
    
    // Qty in middle
    ctx.fillText(`${item.qty}x${Math.floor(item.rate)}`, 300, y); 
    
    // Total on the right
    ctx.textAlign = "right";
    ctx.fillText(`${Math.floor(item.sub_total)}Tk`, PRINTER_WIDTH, y);
    
    y += lineHeight;

    // Line 3: Separator
    ctx.textAlign = "left";
    y += 6; 
    ctx.fillRect(0, y, PRINTER_WIDTH, 1); // Draw thin line
    y += 20; // Space after line for next item
  }

  return canvasToEscPosImage(canvas);
}

// render qr code
async function renderQRCodeImage(url) {
  try {
    const img = await loadImage(url);
    
    // Scale image to fit printer width if it's too large
    const maxWidth = 150; // Use 80% width for better margins
    const scale = maxWidth / img.width;
    const displayWidth = img.width > maxWidth ? maxWidth : img.width;
    const displayHeight = img.width > maxWidth ? img.height * scale : img.height;

    const canvas = new Canvas(PRINTER_WIDTH, displayHeight + 20);
    const ctx = canvas.getContext("2d");

    // 1. Background must be white
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 2. Center the image
    const x = (PRINTER_WIDTH - displayWidth) / 2;
    ctx.drawImage(img, x, 10, displayWidth, displayHeight);

    return canvasToEscPosImage(canvas);
  } catch (error) {
    console.error("Failed to load image:", error);
    // Return empty buffer or a text error so the print job doesn't crash
    return Buffer.from("\n [Image Error] \n");
  }
}

// ================= KOT RENDERER =================
async function renderKotItems(items = []) {
  const lineHeight = 45;
  const fontSize = 28;
  
  // Calculate height based on 3 lines per item (Name, Variant/Qty, Separator) + Header
  const totalLines = 2 + (items.length * 3);
  const height = totalLines * lineHeight/2;
  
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

  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, canvas.width, (lineHeight+2));
  ctx.fillStyle = "white";
  ctx.fillText("Items", 0, y);
  ctx.fillText("Qty", 360, y); // Positioned in the middle
  ctx.textAlign = "right";
  ctx.fillText("Amount", PRINTER_WIDTH, y); // Flushed to the right edge
  y += lineHeight + 8;

ctx.fillStyle = "black";
ctx.textAlign = "left"; // Reset to left for body

  // --- DRAW ITEMS ---
  ctx.font = `${fontSize}px Bangla`;
  for (const item of items) {
    const parts = item.product?.name?.split("/") || [];
    const name = parts[0]?.trim() || parts[1]?.trim() || "";
    const deleted = item?.isDeleted ? " (Delete Item)" : "";

    // Line 1: Item Name
    ctx.font = `bold ${fontSize}px Bangla`;
    ctx.fillText(`${name}${deleted}`, 0, y);
  ctx.fillText(item.variation?.variation || "-", 380, y); 
  ctx.textAlign = "right";
  ctx.fillText(String(item.qty || 0), PRINTER_WIDTH, y); // Flushed to the right edge
    y += lineHeight;
    ctx.textAlign = "left";
    y += 10;

    // Line 3: Separator

    ctx.fillRect(0, y, PRINTER_WIDTH, 2); 
    y += 15;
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
      // Buffer.from("Line Start \n"),
      // FEED(2),
    );

    buffers.push(
      ALIGN_CENTER,
      BOLD_ON,
      Buffer.from("Kitchen Order Ticket (KOT)\n"),
      BOLD_OFF,
      ALIGN_LEFT,
      Buffer.from(HR),
      FEED(),
      Buffer.from(
        line(`Type: ${data.orderType || ""}`, `Waiter: ${data.waiter || ""}`),
      ),
      Buffer.from(
        line(
          `Table No: ${data.table_id || ""}`,
          `Token No: ${data.token || ""}`,
        ),
      ),
      FEED(),
      // Buffer.from(HR),
    );

    // Render items using Skia
    buffers.push( await renderKotItems(data.items || []));

    // Optional note
    if (data.order_note) {
      buffers.push(
        FEED(),
        Buffer.from(HR),
        Buffer.from(`Note: ${data.order_note}\n`),
        Buffer.from(HR),
      );
    }

    buffers.push(
      Buffer.from(HR),
      Buffer.from(
        line(`Order ID: ${data.id || ""}`, `Order By: ${data.action_id || ""}`),
      ),
      Buffer.from(
        line(`Date: ${currentTime.date}`, `Time: ${currentTime.time}`),
      ),
      Buffer.from(HR),
      FEED(3),
      CUT,
    );

    // buffers.push(
    //   FEED(),
    //   Buffer.from("Line ends \n"),
    //   FEED(5),
    //   CUT,
    // );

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

    // buffers.push(
    // INIT,
    // ALIGN_CENTER)


    buffers.push(
    INIT,
    ALIGN_CENTER,
    BOLD_ON,
    SIZE_DOUBLE,
    Buffer.from("Food Garden\n"),
    SIZE_NORMAL,
    BOLD_OFF,
    Buffer.from("Jhaudanga, Satkhira Bazar, Satkhira\n"),
    Buffer.from("Mobile: 01974619293, 01713619293\n"),
    Buffer.from("Website:www.foodgardencafe.com\n"),
    FEED(),
    ALIGN_LEFT,
      Buffer.from(HR),
    );

    buffers.push(
      await renderCustomerName(data.customer?.name, data.customer?.phone),
    );

    buffers.push(
      Buffer.from(
        line(`Date: ${currentTime.date}`, `Time: ${currentTime.time}`),
      ),
      FEED(),
    );

    buffers.push(await renderItems(data.items));

    const totalDue =  Math.floor(data.final_receivable - (data.paid || 0));

  buffers.push(
    // FEED(),
    Buffer.from(HR),
    BOLD_ON,
    Buffer.from(line("Subtotal", `${Math.floor(data?.receivable ?? 0)}Tk`)),
    BOLD_OFF,
    Buffer.from(line("Discount", `(-) ${Math.floor(data.discount)}Tk`)),
    Buffer.from(line("Delivery Charge", `(+) ${Math.floor(data.delivery_charge)}Tk`)),
    Buffer.from(line("Previous Due", `(+) ${Math.floor(data.previous_due) || 0}Tk`)),
    Buffer.from(HR),
    BOLD_ON,
    Buffer.from(line("Grand Total", `${Math.floor(data.final_receivable)}Tk`)),
    BOLD_OFF,
    Buffer.from(line("Total Paid", `${Math.floor(data.paid) || 0}Tk`)),
    Buffer.from(line("Total Due", `${totalDue}Tk`)),
    FEED(1),
    Buffer.from(HR),
    Buffer.from(line(`Billing By: ${data.billingBy}`, `Waiter: ${data.waiter.fname}`)),
    Buffer.from(line(`Table No: ${data.table_id}`, `Order ID: ${data.id}`)),
    Buffer.from(HR),
    ALIGN_CENTER,
  Buffer.from(`Payment Status : ${totalDue > 0 ? "Due":"Paid"}\n`),
  )

  buffers.push( await renderQRCodeImage("https://test.bdchefchoice.com/dashboard/images/qr.jpeg"));
  buffers.push(
    FEED(1), 
    Buffer.from("Make Bkash Payment ( Scan QR Code)\n"),
    Buffer.from("Bkash (Payment): 01713-619293\n"),
    Buffer.from("Nagod (Send Money): 01740-133050\n"),
    FEED(5),
    CUT
  )

    await sendToPrinter(Buffer.concat(buffers));
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/test", (req, res)=>{
  return res.json({success:true})
})

// Explicitly bind to '0.0.0.0' interface to allow cross-network routing
const PORT = 3001;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`=========================================`);
  console.log(` SKIA BANGLA PRINTER RUNNING ON PORT ${PORT} `);
  console.log(`=========================================`);
});