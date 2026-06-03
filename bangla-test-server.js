// const express = require("express");
// const net = require("net");
// const { createCanvas, registerFont } = require("canvas");

// const app = express();

// // ================= CONFIG =================
// const PRINTER_IP = "192.168.1.87";
// const PRINTER_PORT = 9100;
// const PRINTER_WIDTH = 384; // 58mm printer = 384px

// // Register Bangla font
// registerFont("./NotoSansBengali-Regular.ttf", { family: "Bangla" });

// // ================= ESC/POS =================
// const ESC = Buffer.from([0x1b]);
// const GS = Buffer.from([0x1d]);
// const INIT = Buffer.concat([ESC, Buffer.from("@")]);
// const CUT = Buffer.concat([GS, Buffer.from("V"), Buffer.from([0])]);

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
//     }, 5000);
//   });
// }

// // ================= Convert Canvas to ESC/POS Image =================
// function canvasToEscPosImage(canvas) {
//   const ctx = canvas.getContext("2d");
//   const { width, height } = canvas;
//   const imageData = ctx.getImageData(0, 0, width, height).data;

//   const bytesPerRow = Math.ceil(width / 8);
//   const imageBuffer = Buffer.alloc(bytesPerRow * height);

//   for (let y = 0; y < height; y++) {
//     for (let x = 0; x < width; x++) {
//       const i = (y * width + x) * 4;
//       const r = imageData[i];
//       const g = imageData[i + 1];
//       const b = imageData[i + 2];

//       const grayscale = (r + g + b) / 3;
//       const bit = grayscale < 128 ? 1 : 0;

//       if (bit) {
//         const byteIndex = y * bytesPerRow + (x >> 3);
//         imageBuffer[byteIndex] |= 0x80 >> (x & 7);
//       }
//     }
//   }

//   const header = Buffer.concat([
//     GS,
//     Buffer.from("v0"),
//     Buffer.from([0]),
//     Buffer.from([bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff]),
//     Buffer.from([height & 0xff, (height >> 8) & 0xff]),
//   ]);

//   return Buffer.concat([header, imageBuffer]);
// }

// // ================= TEST ROUTE =================
// app.post("/test-bangla", async (req, res) => {
//   try {
//     const data = req.body || {};
//     // if(!name || !amount){
//       return res.json({data, error:true, message:"Request body is not provided"});
//     // }
//     const canvas = createCanvas(PRINTER_WIDTH, 120);
//     const ctx = canvas.getContext("2d");

//     ctx.fillStyle = "white";
//     ctx.fillRect(0, 0, canvas.width, canvas.height);

//     ctx.fillStyle = "black";
//     ctx.font = "24px Bangla";
//     ctx.fillText(name, 10, 65);
//     ctx.fillText(amount, 10, 100);
//     ctx.fillStyle = "black";

//     const imageBuffer = canvasToEscPosImage(canvas);

//     const finalBuffer = Buffer.concat([
//       INIT,
//       imageBuffer,
//       Buffer.from("\n\n\n"),
//       CUT,
//     ]);

//     await sendToPrinter(finalBuffer);

//     res.json({ success: true, message: "Bangla image test printed" });

//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// });

// app.listen(5000, () => {
//   console.log("Bangla Image Test Server running on port 5000");
// });