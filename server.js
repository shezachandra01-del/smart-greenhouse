
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { Redis } = require("@upstash/redis");

const app = express();
const PORT = 3000;

const redis = new Redis({
    url: process.env.SMART_GREENHOUSE_KV_KV_REST_API_URL,
    token: process.env.SMART_GREENHOUSE_KV_KV_REST_API_TOKEN
});

app.use(cors());
app.use(express.json());

const defaultSimulation = {
    soilMoisture: 50,
    lightIntensity: 50,
    source: "default",
    revision: 0,
    updatedAt: null
};

const defaultSensorData = {
    soilMoisture: 50,
    lightIntensity: 50,
    pumpStatus: false,
    fanStatus: false,
    updatedAt: null
};

const defaultDeviceCommand = {
    mode: "auto",
    pump: false,
    fan: false
};

const SIMULATION_KEY = "greenhouse:simulation";
const SENSOR_KEY = "greenhouse:sensorData";
const CONTROL_KEY = "greenhouse:deviceCommand";

// Membuat pembaruan nilai sensor bersama
async function updateSimulation(soilMoisture, lightIntensity, source) {
    const previous = await redis.get(SIMULATION_KEY);

    const simulationData = {
        soilMoisture,
        lightIntensity,
        source,
        revision: (previous?.revision ?? 0) + 1,
        updatedAt: new Date().toISOString()
    };

    await redis.set(SIMULATION_KEY, simulationData);

    return simulationData;
}

// Halaman utama API
app.get("/", (req, res) => {
    res.json({
        message: "Smart Greenhouse API is running",
        database: "Upstash Redis"
    });
});

// ========================================
// INPUT SENSOR BERSAMA
// ========================================

// Website mengambil nilai sensor yang sedang berlaku
app.get("/api/simulation", async (req, res) => {
    try {
        const data = await redis.get(SIMULATION_KEY);
        res.json(data || defaultSimulation);
    } catch (error) {
        console.error("Get simulation error:", error);
        res.status(500).json({
            message: "Failed to retrieve simulation values"
        });
    }
});

// Website mengubah nilai sensor
app.post("/api/simulation", async (req, res) => {
    try {
        const { soilMoisture, lightIntensity } = req.body;

        if (
            !Number.isInteger(soilMoisture) ||
            !Number.isInteger(lightIntensity) ||
            soilMoisture < 0 ||
            soilMoisture > 100 ||
            lightIntensity < 0 ||
            lightIntensity > 100
        ) {
            return res.status(400).json({
                message: "Sensor values must be integers between 0 and 100"
            });
        }

        const data = await updateSimulation(
            soilMoisture,
            lightIntensity,
            "website"
        );

        res.json({
            message: "Website sensor input saved",
            data
        });
    } catch (error) {
        console.error("Website simulation error:", error);
        res.status(500).json({
            message: "Failed to save simulation values"
        });
    }
});

// Wokwi mengirim perubahan potentiometer dan LDR
app.post("/api/wokwi-input", async (req, res) => {
    try {
        const { soilMoisture, lightIntensity } = req.body;

        if (
            !Number.isInteger(soilMoisture) ||
            !Number.isInteger(lightIntensity) ||
            soilMoisture < 0 ||
            soilMoisture > 100 ||
            lightIntensity < 0 ||
            lightIntensity > 100
        ) {
            return res.status(400).json({
                message: "Sensor values must be integers between 0 and 100"
            });
        }

        const data = await updateSimulation(
            soilMoisture,
            lightIntensity,
            "wokwi"
        );

        res.json({
            message: "Wokwi sensor input saved",
            data
        });
    } catch (error) {
        console.error("Wokwi input error:", error);
        res.status(500).json({
            message: "Failed to save Wokwi input"
        });
    }
});

// ========================================
// STATUS SENSOR DAN PERANGKAT
// ========================================

// ESP32 mengirim status aktual Pump dan Fan
app.post("/api/sensors", async (req, res) => {
    try {
        const { pumpStatus, fanStatus } = req.body;

        if (
            typeof pumpStatus !== "boolean" ||
            typeof fanStatus !== "boolean"
        ) {
            return res.status(400).json({
                message: "Invalid device status"
            });
        }

        const simulation =
            await redis.get(SIMULATION_KEY) || defaultSimulation;

        const sensorData = {
            soilMoisture: simulation.soilMoisture,
            lightIntensity: simulation.lightIntensity,
            pumpStatus,
            fanStatus,
            updatedAt: new Date().toISOString()
        };

        await redis.set(SENSOR_KEY, sensorData);

        res.json({
            message: "Device status saved",
            data: sensorData
        });
    } catch (error) {
        console.error("Sensor error:", error);
        res.status(500).json({
            message: "Failed to save sensor data"
        });
    }
});

// Website mengambil nilai sensor dan status perangkat
app.get("/api/sensors", async (req, res) => {
    try {
        const simulation =
            await redis.get(SIMULATION_KEY) || defaultSimulation;

        const sensorData =
            await redis.get(SENSOR_KEY) || defaultSensorData;

        res.json({
            soilMoisture: simulation.soilMoisture,
            lightIntensity: simulation.lightIntensity,
            pumpStatus: sensorData.pumpStatus,
            fanStatus: sensorData.fanStatus,
            updatedAt: sensorData.updatedAt
        });
    } catch (error) {
        console.error("Get sensor error:", error);
        res.status(500).json({
            message: "Failed to retrieve sensor data"
        });
    }
});

// ========================================
// KONTROL PERANGKAT
// ========================================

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
                await redis.get(CONTROL_KEY);

            deviceCommand = {
                mode: "auto",
                pump: previousCommand?.pump ?? false,
                fan: previousCommand?.fan ?? false
            };
        }

        await redis.set(CONTROL_KEY, deviceCommand);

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

app.get("/api/control", async (req, res) => {
    try {
        const command = await redis.get(CONTROL_KEY);
        res.json(command || defaultDeviceCommand);
    } catch (error) {
        console.error("Get control error:", error);
        res.status(500).json({
            message: "Failed to retrieve control command"
        });
    }
});

// Menjalankan server lokal
if (require.main === module) {
    app.listen(PORT, "0.0.0.0", () => {
        console.log(`Smart Greenhouse API running at http://localhost:${PORT}`);
    });
}

module.exports = app;
