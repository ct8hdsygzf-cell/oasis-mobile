
export default async ({ req, res, log, error }) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  };

  const send = (data, status = 200) =>
    res.json(data, status, headers);

  if (req.method === "OPTIONS") {
    return res.text("", 204, headers);
  }

  if (req.method === "GET") {
    return send({
      success: true,
      message: "OASIS MOBILE API is online"
    });
  }

  if (req.method !== "POST") {
    return send({
      success: false,
      message: "Method not allowed"
    }, 405);
  }

  try {
    const body = req.bodyJson || {};
    const key = String(body.key || "").trim();

    if (!key) {
      return send({
        success: false,
        message: "Введите KEY"
      }, 400);
    }

    const endpoint = process.env.APPWRITE_ENDPOINT;
    const projectId = process.env.APPWRITE_PROJECT_ID;
    const databaseId = process.env.APPWRITE_DATABASE_ID;
    const tableId = process.env.APPWRITE_TABLE_ID;
    const apiKey = process.env.APPWRITE_API_KEY;

    if (!endpoint || !projectId || !databaseId ||
        !tableId || !apiKey) {
      error("Missing server variables");
      return send({
        success: false,
        message: "Ошибка настроек сервера"
      }, 500);
    }

    const query = JSON.stringify({
      method: "equal",
      column: "key",
      values: [key]
    });

    const url = new URL(
      `${endpoint.replace(/\/$/, "")}/tablesdb/${databaseId}/tables/${tableId}/rows`
    );

    url.searchParams.append("queries[]", query);
    url.searchParams.set("limit", "1");

    log("OASIS: checking KEY");

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "X-Appwrite-Project": projectId,
        "X-Appwrite-Key": apiKey
      }
    });

    const responseText = await response.text();

    if (!response.ok) {
      error("DATABASE ERROR " + response.status + ": " + responseText);

      return send({
        success: false,
        message: "Ошибка базы данных"
      }, 500);
    }

    let data;

    try {
      data = JSON.parse(responseText);
    } catch {
      error("Invalid database JSON response");
      return send({
        success: false,
        message: "Неверный ответ базы данных"
      }, 500);
    }

    const row = data.rows?.[0];

    if (!row) {
      return send({
        success: false,
        message: "KEY не найден"
      });
    }

    if (String(row.status).toLowerCase() !== "active") {
      return send({
        success: false,
        message: "KEY заблокирован"
      });
    }

    if (row.expiresAt) {
      const expiry = Date.parse(row.expiresAt);

      if (!Number.isFinite(expiry) || expiry < Date.now()) {
        return send({
          success: false,
          message: "Срок действия KEY истёк"
        });
      }
    }

    log("OASIS: KEY accepted");

    return send({
      success: true,
      message: "Доступ разрешён"
    });

  } catch (e) {
    error("SERVER ERROR: " + String(e));

    return send({
      success: false,
      message: "Ошибка сервера"
    }, 500);
  }
};
