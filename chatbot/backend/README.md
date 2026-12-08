# Lokale chatbot-backend

De backend serveert de Nora's Flora-pagina en stuurt chatberichten door naar Ollama.

1. Zorg dat Node.js 18 of nieuwer en Ollama zijn geïnstalleerd.
2. Start Ollama en haal het ingestelde model op, bijvoorbeeld `ollama pull llama3.2:3b`.
3. Kopieer `.env.example` naar `.env` als je de standaardinstellingen wilt aanpassen. Zet geen geheime sleutels in browsercode of in Git.
4. Open een terminal in `chatbot\backend` en start de server met `npm.cmd start`.
5. Open `http://127.0.0.1:3001`.

De server luistert alleen op `127.0.0.1`.
