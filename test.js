const { createCanvas, registerFont } = require('canvas');
const path = require('path');

// Register the font so Canvas can see it
registerFont(path.join(__dirname, 'fonts/Kalpurush.ttf'), { family: 'BanglaFont' });

const escpos = require('escpos');
escpos.USB = require('escpos-usb');

const device = new escpos.USB(); // Or Network/Serial depending on your printer
const printer = new escpos.Printer(device);

const canvas = generateBanglaReceipt("মোট বিল: ৫০০ টাকা");
const image = new escpos.Image(canvas); // The library handles the canvas-to-bitmap conversion

device.open((err) => {
    if (err) return console.error(err);

    printer
        .align('ct')
        .raster(image) // Use .raster() for better quality than .image()
        .cut()
        .close();
});

const net = require('net');
const sharp = require('sharp');
const escpos = require('escpos');
escpos.Network = require('escpos-network');




// You can keep your own sendToPrinter or use escpos one
const PRINTER_IP = '192.168.1.100';   // ← change
const PRINTER_PORT = 9100;            // most common ESC/POS port

function generateBanglaReceipt(text) {
    const width = 384; // Standard 58mm printer width
    const height = 100; // Adjust based on content length
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');

    // 1. Background (Must be white for thermal printing)
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);

    // 2. Text Style
    ctx.fillStyle = "black";
    ctx.font = '28px "BanglaFont"'; // Use the name you registered
    ctx.textAlign = "center";

    // 3. Draw the Bangla Text
    // Rendering here handles "Yukto-Borno" correctly
    ctx.fillText(text, width / 2, 50);

    return canvas;
}


// ────────────────────────────────────────
const testController = async (_, res) => {
  try {
    const text = "আমার সোনার বাংলা, আমি তোমায় ভালোবাসি\nচিরদিন তোমার আকাশ, তোমার বাতাস আমার প্রাণে বাজায় বাঁশি";


    
device.open((err) => {
    if (err) return console.error(err);

    printer
        .align('ct')
        .raster(image) // Use .raster() for better quality than .image()
        .cut()
        .close();
});
    return res.json({ success: true, message: "Bangla text printed" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

module.exports = testController;