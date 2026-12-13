// Every service is started by this process; no external endpoint is accepted.
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { MongoClient, ObjectId } from "mongodb";
import { createClient } from "@redis/client";

const host = "127.0.0.1";
const socketRoot = dirname(dirname(fileURLToPath(import.meta.url)));
export const toBookingId = (i) => i.toString(16).padStart(24, "0");
export const toUserId = (i, role) => String(role === "rider" ? 1 : 2) + i.toString(16).padStart(23, "0");

export function signUser(secret, userId) {
  const payload = Buffer.from(JSON.stringify({ userId, exp: Date.now() + 10 * 60_000 })).toString("base64url");
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

export async function eventually(read, label, timeout = 30_000) {
  const until = Date.now() + timeout;
  let error;
  do {
    try {
      const found = await read();
      if (found) return found;
    } catch (e) { error = e; }
    await wait(100);
  } while (Date.now() < until);
  throw new Error(`Timed out awaiting ${label}`, { cause: error });
}

async function port() {
  const s = createServer();
  await new Promise((resolve, reject) => s.once("error", reject).listen(0, host, resolve));
  const { port } = s.address();
  await new Promise((resolve) => s.close(resolve));
  return port;
}

export async function startServices(n) {
  if (!process.env.BENCH_MONGOD || !process.env.BENCH_REDIS_SERVER) {
    throw new Error("Set BENCH_MONGOD and BENCH_REDIS_SERVER to the local executable paths");
  }
  const temp = await mkdtemp(join(tmpdir(), "jaatri-staging-"));
  const processes = new Map();
  const secret = randomBytes(32).toString("hex");
  const prefix = `qa:${randomBytes(8).toString("hex")}`;
  let mongo, direct, redis, redisProcess;
  function launch(exe, args, opts = {}) {
    const p = spawn(exe, args, { stdio: ["ignore", "ignore", "pipe"], ...opts });
    processes.set(p, "");
    p.on("error", (error) => processes.set(p, String(error)));
    p.stderr.on("data", (data) => processes.set(p, (processes.get(p) + String(data)).slice(-3000)));
    return p;
  }
  async function stop(p) {
    if (!p || p.exitCode !== null || p.signalCode || !p.pid) return;
    p.kill("SIGTERM");
    await eventually(() => p.exitCode !== null || p.signalCode, "service shutdown", 8000).catch(() => p.kill("SIGKILL"));
  }
  async function close() {
    if (redis?.isOpen) redis.destroy();
    await mongo?.close();
    await direct?.close();
    await Promise.all([...processes.keys()].reverse().map(stop));
    await rm(temp, { recursive: true, force: true });
  }
  try {
    const mongoPort = await port(), redisPort = await port();
    launch(process.env.BENCH_MONGOD, ["--dbpath", temp, "--port", String(mongoPort),
      "--bind_ip", host, "--nounixsocket", "--replSet", "jaatriQA", "--wiredTigerCacheSizeGB", "0.5", "--logpath", join(temp, "mongo.log")]);
    function startRedis() {
      redisProcess = launch(process.env.BENCH_REDIS_SERVER, ["--bind", host, "--port", String(redisPort),
        "--protected-mode", "yes", "--save", "", "--appendonly", "no"]);
    }
    startRedis();
    const base = `mongodb://${host}:${mongoPort}`;
    direct = new MongoClient(`${base}/?directConnection=true`, { serverSelectionTimeoutMS: 1500 });
    await eventually(() => direct.connect(), "Mongo process").catch(async (e) => {
      const log = await readFile(join(temp, "mongo.log"), "utf8").catch(() => "");
      const firstErrors = log.split("\n").filter((l) => /"s":"[EF]"/.test(l)).slice(0, 3).join("\n");
      throw new Error(`${e.message}: ${firstErrors}`, { cause: e });
    });
    await direct.db("admin").command({ replSetInitiate: {
      _id: "jaatriQA", members: [{ _id: 0, host: `${host}:${mongoPort}` }],
    } });
    await eventually(async () => (await direct.db("admin").command({ hello: 1 })).isWritablePrimary, "Mongo primary");
    const mongoUri = `${base}/jaatriStaging?replicaSet=jaatriQA`;
    const redisUrl = `redis://${host}:${redisPort}`;
    redis = createClient({ url: redisUrl });
    redis.on("error", () => {});
    await redis.connect();
    mongo = await MongoClient.connect(mongoUri);
    const db = mongo.db();
    for (let start = 0; start < n; start += 1000) {
      const bookings = [], users = [];
      for (let i = start; i < Math.min(n, start + 1000); i++) {
        const user = new ObjectId(toUserId(i, "rider")), driver = new ObjectId(toUserId(i, "driver"));
        bookings.push({ _id: new ObjectId(toBookingId(i)), user, driver, status: "started" });
        users.push({ _id: user, role: "user", name: "Synthetic rider", isVendorBlocked: false },
          { _id: driver, role: "driver", name: "Synthetic driver", isVendorBlocked: false });
      }
      await Promise.all([db.collection("users").insertMany(users), db.collection("bookings").insertMany(bookings)]);
    }
    async function startGateway({ mode = "main", batch = false } = {}) {
      const p = await port();
      const child = launch(process.execPath, [join(socketRoot, "index.js")], {
        cwd: temp,
        env: { PATH: process.env.PATH, NODE_ENV: "production", PORT: String(p),
          SOCKET_BIND_HOST: host, SOCKET_GATEWAY_MODE: mode, RIDER_GPS_BATCH_ENABLED: String(batch),
          MONGODB_URI: mongoUri, SOCKET_INTERNAL_SECRET: secret,
          WHATSAPP_PROVIDER: "meta", RIDER_POSITION_RELAY_ENABLED: "true",
          RIDER_POSITION_REDIS_URL: redisUrl, RIDER_POSITION_REDIS_PREFIX: prefix },
      });
      const baseUrl = `http://${host}:${p}`;
      const health = async () => (await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(1000) })).json();
      await eventually(async () => {
        if (child.exitCode !== null) throw new Error(processes.get(child));
        return (await health()).riderLiveReady;
      }, "gateway ready").catch((e) => {
        throw new Error(`${e.message}: ${processes.get(child)}`, { cause: e });
      });
      return { baseUrl, health, mode, stop: () => stop(child), child };
    }
    return { db, redis, prefix, secret, startGateway, stopRedis: () => stop(redisProcess), startRedis, close };
  } catch (error) {
    console.error([...processes.values()].filter(Boolean));
    await close();
    throw error;
  }
}
