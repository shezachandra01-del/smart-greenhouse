
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { Redis } = require("@upstash/redis");

const app = express();
const PORT = 3000;

// Koneksi ke Upstash Redis
const redis = new Redis({
    url: process.env.SMART_GREENHOUSE_KV_KV_REST_API_URL,
    token: process.env.SMART_GREENHOUSE_KV_KV_REST_API_TOKEN
});

app.use(cors());
app.use(express.json());

// Nilai default jika Redis belum memiliki data
const defaultSensorData = {
    soilMoisture: 0,
    lightIntensity: 0,
    pumpStatus: false,
    fanStatus: false,
    updatedAt: null
};

const defaultDeviceCommand = {
    mode: "auto",
    pump: false,
    fan: false
};

// Halaman utama API
app.get("/", (req, res) => {
    res.json({
        message: "Smart Greenhouse API is running",
        database: "Upstash Redis"
    });
});

// ESP32 mengirim data sensor
app.post("/api/sensors", async (req, res) => {
    try {
        const {
            soilMoisture,
            lightIntensity,
            pumpStatus,
            fanStatus
        } = req.body;

        if (
            typeof soilMoisture !== "number" ||
            typeof lightIntensity !== "number" ||
            typeof pumpStatus !== "boolean" ||
            typeof fanStatus !== "boolean"
        ) {
            return res.status(400).json({
                message: "Invalid sensor data"
            });
        }

        const sensorData = {
            soilMoisture,
            lightIntensity,
            pumpStatus,
            fanStatus,
            updatedAt: new Date().toISOString()
        };

        await redis.set("greenhouse:sensorData", sensorData);

        res.json({
            message: "Sensor data saved to Redis",
            data: sensorData
        });
    } catch (error) {
        console.error("Sensor error:", error);
        res.status(500).json({
            message: "Failed to save sensor data"
        });
    }
});

// Website mengambil data sensor
app.get("/api/sensors", async (req, res) => {
    try {
        const sensorData = await redis.get("greenhouse:sensorData");

        res.json(sensorData || defaultSensorData);
    } catch (error) {
        console.error("Get sensor error:", error);
        res.status(500).json({
            message: "Failed to retrieve sensor data"
        });
    }
});

// Website mengirim perintah kontrol
app.post("/api/control", async (req, res) => {
    try {
        const { mode, pump, fan } = req.body;

        if (mode !== "auto" && mode !== "manual") {
            return res.status(400).json({
                message: "Mode must be auto or manual"
            });
        }

        let deviceCommand;

        if (mode === "manual") {
            if (
                typeof pump !== "boolean" ||
                typeof fan !== "boolean"
            ) {
                return res.status(400).json({
                    message: "Manual mode requires pump and fan boolean values"
                });
            }

            deviceCommand = {
                mode: "manual",
                pump,
                fan
            };
        } else {
            const previousCommand =
                await redis.get("greenhouse:deviceCommand");

            deviceCommand = {
                mode: "auto",
                pump: previousCommand?.pump ?? false,
                fan: previousCommand?.fan ?? false
            };
        }

        await redis.set("greenhouse:deviceCommand", deviceCommand);

        res.json({
            message: "Control command saved to Redis",
            command: deviceCommand
        });

    } catch (error) {
        console.error("Control error:", error);

        res.status(500).json({
            message: "Failed to save control command"
        });
    }
});

// ESP32 mengambil perintah kontrol
app.get("/api/control", async (req, res) => {
    try {
        const deviceCommand = await redis.get("greenhouse:deviceCommand");

        res.json(deviceCommand || defaultDeviceCommand);
    } catch (error) {
        console.error("Get control error:", error);
        res.status(500).json({
            message: "Failed to retrieve control command"
        });
    }
});

// Menjalankan server secara lokal
if (require.main === module) {
    app.listen(PORT, "0.0.0.0", () => {
        console.log(`Smart Greenhouse API running at http://localhost:${PORT}`);
    });
}

// Export untuk Vercel
module.exports = app;
