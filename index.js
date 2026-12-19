
export default async ({ req, res, log, error }) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json"
  };

  if (req.method === "OPTIONS") {
    return res.text("", 204, headers);
  }

  if (req.method !== "POST") {
    return res.json({ success: false, message: "Method not allowed" }, 405, headers);
  }

  try {
    const key = String(req.bodyJson?.key || "").trim();

    if (!key || key.length > 200) {
      return res.json({
        success: false,
        message: "Введи правильный KEY"
      }, 400, headers);
    }

    const endpoint = process.env.APPWRITE_ENDPOINT;
    const projectId = process.env.APPWRITE_PROJECT_ID;
    const databaseId = process.env.APPWRITE_DATABASE_ID;
    const tableId = process.env.APPWRITE_TABLE_ID;
    const apiKey = process.env.APPWRITE_API_KEY;

    if (!endpoint || !projectId || !databaseId || !tableId || !apiKey) {
      throw new Error("Server variables are missing");
    }

    const query = JSON.stringify({
      method: "equal",
      column: "key",
      values: [key]
    });

    const url = `${endpoint.replace(/\/$/, "")}/tablesdb/${databaseId}/tables/${tableId}/rows?queries[]=${encodeURIComponent(query)}&limit=1`;

    const response = await fetch(url, {
      headers: {
        "X-Appwrite-Project": projectId,
        "X-Appwrite-Key": apiKey
      }
    });

    if (!response.ok) {
      throw new Error("Database request failed");
    }

    const data = await response.json();
    const row = data.rows?.[0];

    if (!row) {
      return res.json({
        success: false,
        message: "KEY не найден"
      }, 200, headers);
    }

    if (row.status !== "active") {
      return res.json({
        success: false,
        message: "KEY заблокирован"
      }, 200, headers);
    }

    if (row.expiresAt) {
      let expiry = Number(row.expiresAt);

      if (!Number.isFinite(expiry)) {
        expiry = Date.parse(row.expiresAt);
      } else if (expiry > 0 && expiry < 1000000000000) {
        expiry *= 1000;
      }

      if (!Number.isFinite(expiry) || expiry < Date.now()) {
        return res.json({
          success: false,
          message: "Срок действия KEY истёк"
        }, 200, headers);
      }
    }

    return res.json({
      success: true,
      message: "Доступ разрешён"
    }, 200, headers);

  } catch (e) {
    error(String(e));

    return res.json({
      success: false,
      message: "Ошибка сервера"
    }, 500, headers);
  }
};
