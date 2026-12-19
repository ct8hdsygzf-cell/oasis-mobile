async function checkKey() {
  const input = document.getElementById("key");
  const result = document.getElementById("result");

  const key = input.value.trim();

  if (!key) {
    result.textContent = "Введи KEY!";
    return;
  }

  result.textContent = "Проверяем KEY...";

  try {
    const response = await fetch(
      "https://starter-function-vqea.fra.appwrite.run",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          key: key
        })
      }
    );

    const data = await response.json();

    result.textContent = data.message || "Неизвестный ответ сервера";

  } catch (error) {
    console.error(error);
    result.textContent = "Ошибка соединения с сервером";
  }
}
