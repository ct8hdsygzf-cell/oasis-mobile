
export default async ({ req, res, log, error }) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  };

  // Проверка CORS
  if (req.method === "OPTIONS") {
    return res.text("", 204, headers);
  }

  // Проверка работы сервера
  if (req.method === "GET") {
    return res.json({
      success: true,
      message: "OASIS MOBILE API is online"
    }, 200, headers);
  }

  if (req.method !== "POST") {
    return res.json({
      success: false,
      message: "Method not allowed"
    }, 405, headers);
  }

  try {
    // Получаем KEY из запроса
    let body = req.bodyJson;

    if (!body && req.body) {
      body = typeof req.body === "string"
        ? JSON.parse(req.body)
        : req.body;
    }

    const key = String(body?.key || "").trim();

    if (!key || key.length > 200) {
      return res.json({
        success: false,
        message: "Введите KEY"
      }, 400, headers);
    }

    // Переменные Appwrite
    const endpoint = process.env.APPWRITE_ENDPOINT;
    const projectId = process.env.APPWRITE_PROJECT_ID;
    const databaseId = process.env.APPWRITE_DATABASE_ID;
    const tableId = process.env.APPWRITE_TABLE_ID;
    const apiKey = process.env.APPWRITE_API_KEY;

    if (!endpoint || !projectId || !databaseId ||
        !tableId || !apiKey) {
      throw new Error("Missing server variables");
    }

    // Ищем KEY в таблице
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
      const details = await response.text();
      log("APPWRITE DATABASE ERROR: " + details);

      return res.json({
        success: false,
        message: "Ошибка базы данных"
      }, response.status, headers);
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
          message: "Срок действия KEY истёк"
        }, 200, headers);
      }
    }

    return res.json({
      success: true,
      message: "Доступ разрешён"
    }, 200, headers);

  } catch (e) {
    error("SERVER ERROR: " + String(e));

    return res.json({
      success: false,
      message: "Ошибка сервера"
    }, 500, headers);
  }
};
