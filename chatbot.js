const chatbox = document.getElementById("chatbox");
const userInput = document.getElementById("user-input");
const sendBtn = document.getElementById("send-btn");
const closeBtn = document.getElementById("close-btn");
const chatbot = document.getElementById("chatbot");
const openBtn = document.getElementById("chatbot-open-btn");
const vscode =
  typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : null;

const chatbotUrl = "http://127.0.0.1:3001";
const conversation = [];
let pendingThinking = null;

if (window.location.protocol === "file:") {
  window.location.replace(chatbotUrl);
}

function addMessage(message, className) {
  const li = document.createElement("li");
  li.textContent = message;
  li.className = className;
  chatbox.appendChild(li);
  chatbox.scrollTop = chatbox.scrollHeight;
  return li;
}

async function getAIResponse(userMessage) {
  if (vscode) {
    vscode.postMessage({ type: "chat", text: userMessage });
    return null;
  }

  if (window.location.protocol === "file:") {
    throw new Error(
      `Open de chatbot via ${chatbotUrl}. Start de backend met \`npm.cmd start\` vanuit de map chatbot\\backend.`
    );
  }

  let response;
  try {
    response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: userMessage,
        history: conversation.slice(0, -1)
      })
    });
  } catch {
    throw new Error(
      `De backend is niet bereikbaar. Start \`npm.cmd start\` vanuit de map chatbot\\backend en open ${chatbotUrl}.`
    );
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `Backend-fout (${response.status})`);
  }

  const data = await response.json();
  return {
    answer: data.answer,
    warning: data.warning
  };
}

async function sendMessage() {
  const userMessage = userInput.value.trim();
  if (!userMessage || sendBtn.disabled) return;

  addMessage(userMessage, "user-message");
  conversation.push({ role: "user", content: userMessage });
  userInput.value = "";

  sendBtn.disabled = true;
  const thinking = addMessage("Even denken...", "bot-message");

  try {
    const result = await getAIResponse(userMessage);
    if (vscode) {
      pendingThinking = thinking;
      return;
    }
    const botResponse = typeof result === "string" ? result : result.answer;
    thinking.textContent = botResponse;
    conversation.push({ role: "assistant", content: botResponse });
    if (typeof result === "object" && result.warning) {
      addMessage(result.warning, "bot-message");
    }
  } catch (error) {
    thinking.textContent = `Sorry, er ging iets mis: ${error.message}`;
  } finally {
    if (!vscode) {
      sendBtn.disabled = false;
      userInput.focus();
    }
  }
}

sendBtn.addEventListener("click", sendMessage);
userInput.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});
closeBtn.addEventListener("click", () => {
  chatbot.hidden = true;
  openBtn.hidden = false;
  openBtn.focus();
});

openBtn.addEventListener("click", () => {
  openBtn.hidden = true;
  chatbot.hidden = false;
  userInput.focus();
});

if (vscode) {
  window.addEventListener("message", event => {
    const message = event.data;
    if (message.type === "chatResponse" && pendingThinking) {
      pendingThinking.textContent = message.text;
      conversation.push({ role: "assistant", content: message.text });
      pendingThinking = null;
      sendBtn.disabled = false;
      userInput.focus();
    }
    if (message.type === "chatError" && pendingThinking) {
      pendingThinking.textContent = `Sorry, er ging iets mis: ${message.text}`;
      pendingThinking = null;
      sendBtn.disabled = false;
      userInput.focus();
    }
  });
}
