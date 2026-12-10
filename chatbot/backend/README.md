# Lokale chatbot-backend

De backend serveert de Nora's Flora-pagina en stuurt chatberichten door naar Cloudflare Workers AI.
De chatbot beantwoordt alleen vragen over deze website en bloemen/planten; andere vragen worden vriendelijk afgewezen.
De zichtbare tekst van alle HTML-pagina's in de websitehoofdmap wordt bij elk antwoord als broncontext ingelezen.
Bij chatverzoeken worden de vraag en websitecontext naar Cloudflare Workers AI verzonden.

1. Zorg dat Node.js 18 of nieuwer is geïnstalleerd.
2. Kopieer `.env.example` naar `.env`.
3. Stel in `.env` een Cloudflare Workers AI API-token, Account ID en model in. Zet het token nooit in browsercode of in Git.
4. Open een terminal in `chatbot\backend` en start de server met `npm.cmd start`.
5. Open `http://127.0.0.1:3001`.

De server luistert alleen op `127.0.0.1`.
