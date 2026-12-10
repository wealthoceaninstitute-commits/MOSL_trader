# WOI AutoTrader web (v2)

Next.js dealing-desk UI. All live data (orders, fills, positions, holdings, prices) arrives over one WebSocket from the backend. Nothing polls.

## Run

    npm install
    NEXT_PUBLIC_API_URL=https://your-backend.example.com npm run dev

`NEXT_PUBLIC_WS_URL` is optional; it defaults to the API URL with `ws(s)://`.
