
export default async ({ req, res, log, error }) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };

  if (req.method === "OPTIONS") {
    return res.empty();
  }

  if (req.method !== "POST") {
    return res.json({
      success: false,
      message: "Используй POST"
    }, 405, headers);
  }

  try {
    const key = String(req.bodyJson?.key || "").trim();

    if (!key || key.length > 200) {
      return res.json({
        success: false,
        message: "Введи KEY"
      }, 400, headers);
    }

    const endpoint = process.env.APPWRITE_ENDPOINT;
    const projectId = process.env.APPWRITE_PROJECT_ID;
    const databaseId = process.env.APPWRITE_DATABASE_ID;
    const tableId = process.env.APPWRITE_TABLE_ID;
    const apiKey = process.env.APPWRITE_API_KEY;

    if (!endpoint || !projectId || !databaseId ||
        !tableId || !apiKey) {
      throw new Error("Missing environment variables");
    }

    const query = JSON.stringify({
      method: "equal",
      column: "key",
      values: [key]
    });

    const url = new URL(
      `${endpoint}/tablesdb/${databaseId}/tables/${tableId}/rows`
    );

    url.searchParams.append("queries[]", query);
    url.searchParams.set("limit", "1");

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "X-Appwrite-Project": projectId,
        "X-Appwrite-Key": apiKey
      }
    });

    if (!response.ok) {
      error(await response.text());
      throw new Error("Database error");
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
      const expiry = Date.parse(row.expiresAt);

      if (!Number.isFinite(expiry) || expiry < Date.now()) {
        return res.json({
          success: false,
          message: "KEY истёк"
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
