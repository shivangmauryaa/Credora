import React from 'react';

/**
 * Full-viewport 404 Error Screen for LGPSM.
 * - Semantic <main> with black fallback background and full-bleed <video> first child
 * - Exact Geist Mono:SemiBold Figma font face
 * - Centered LGPSM pixel mark + logotype header
 * - Centered 404 gradient numeral, 1px white divider, and message
 * - Zero overlays, zero extra UI, zero CSS transitions/animations/hover states
 */
export default function App() {
  return (
    <>
      <style>{`
        @font-face {
          font-family: "Geist Mono:SemiBold";
          font-style: normal;
          font-weight: 600;
          font-display: swap;
          src: url("https://static.figma.com/font/GeistMono_wght__1") format("woff2");
        }

        html,
        body,
        #root {
          margin: 0;
          padding: 0;
          width: 100%;
          min-height: 100svh;
          background-color: #000000;
          overflow-x: hidden;
        }

        .error-page {
          position: relative;
          width: 100%;
          min-height: 100svh;
          background-color: #000000;
          overflow-x: hidden;
        }

        .error-video {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
          opacity: 1;
          z-index: 0;
          pointer-events: none;
        }

        .error-logo {
          justify-content: center;
          position: absolute;
          top: 80px;
          left: 50%;
          transform: translateX(-50%);
          width: 233px;
          height: 40px;
          display: flex;
          align-items: center;
          gap: 14px;
          overflow: visible;
          z-index: 10;
        }

        .error-content {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: 483px;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 44px;
          z-index: 10;
        }

        .error-heading {
          margin: 0;
          padding-bottom: 0.08em;
          overflow: visible;
          font-family: "Geist Mono:SemiBold", monospace;
          font-size: 295.751px;
          font-weight: 600;
          line-height: 1.1;
          letter-spacing: -24.6459px;
          text-align: center;
          background-image: linear-gradient(
            247.3282658084845deg,
            rgb(255, 255, 255) 2.5334%,
            rgba(255, 255, 255, 0.4) 93.612%
          );
          background-clip: text;
          -webkit-background-clip: text;
          color: transparent;
          -webkit-text-fill-color: transparent;
        }

        .error-divider {
          width: 425px;
          height: 1px;
          background-color: #ffffff;
        }

        .error-message {
          margin: 0;
          width: 100%;
          font-family: "Geist Mono:SemiBold", monospace;
          font-size: 24px;
          font-weight: 600;
          line-height: 1.1;
          letter-spacing: -2px;
          color: #ffffff;
          text-align: center;
        }

        @media (max-width: 640px) {
          .error-logo {
            top: 32px;
            left: 50%;
            transform: translateX(-50%) scale(0.75);
            transform-origin: top center;
          }

          .error-content {
            width: min(calc(100% - 40px), 360px);
            gap: 28px;
          }

          .error-heading {
            font-size: clamp(140px, 52vw, 200px);
            letter-spacing: -0.09em;
            height: auto;
            min-height: 0;
            padding-bottom: 0.08em;
          }

          .error-divider {
            width: 100%;
          }

          .error-message {
            font-size: clamp(16px, 4.5vw, 20px);
            letter-spacing: -1.3px;
          }
        }
      `}</style>

      <main className="error-page">
        <video
          className="error-video"
          src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260801_001207_ec20d138-aa45-4b2b-ab8c-bdc71607f240.mp4"
          autoPlay
          loop
          muted
          playsInline
          aria-hidden="true"
        />

        <header className="error-logo"><img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMjAgMzIwIiBmaWxsPSJub25lIiByb2xlPSJpbWciIGFyaWEtbGFiZWw9IkNyZWRvcmEiPgogIDxkZWZzPgogICAgPGxpbmVhckdyYWRpZW50IGlkPSJjcnMtb3RsIiB4MT0iMzIiIHkxPSI1MyIgeDI9IjEwMCIgeTI9IjE0IiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CiAgICAgIDxzdG9wIG9mZnNldD0iMCUiIHN0b3AtY29sb3I9IiMyRjZERjYiIC8+PHN0b3Agb2Zmc2V0PSIxMDAlIiBzdG9wLWNvbG9yPSIjNEI1Q0VCIiAvPgogICAgPC9saW5lYXJHcmFkaWVudD4KICAgIDxsaW5lYXJHcmFkaWVudCBpZD0iY3JzLW90ciIgeDE9IjEwMCIgeTE9IjE0IiB4Mj0iMTY4IiB5Mj0iNTMiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj4KICAgICAgPHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzdCN0NGRiIgLz48c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiM0QjY2RjUiIC8+CiAgICA8L2xpbmVhckdyYWRpZW50PgogICAgPGxpbmVhckdyYWRpZW50IGlkPSJjcnMtb2wiIHgxPSIzMiIgeTE9IjUzIiB4Mj0iMTAwIiB5Mj0iMTc0IiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CiAgICAgIDxzdG9wIG9mZnNldD0iMCUiIHN0b3AtY29sb3I9IiMzNTRBRDgiIC8+PHN0b3Agb2Zmc2V0PSI1NSUiIHN0b3AtY29sb3I9IiMyQTU4RUMiIC8+PHN0b3Agb2Zmc2V0PSIxMDAlIiBzdG9wLWNvbG9yPSIjMzU3M0ZBIiAvPgogICAgPC9saW5lYXJHcmFkaWVudD4KICAgIDxsaW5lYXJHcmFkaWVudCBpZD0iY3JzLW9iciIgeDE9IjEwMCIgeTE9IjE3NCIgeDI9IjE1OSIgeTI9IjEyNyIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPgogICAgICA8c3RvcCBvZmZzZXQ9IjAlIiBzdG9wLWNvbG9yPSIjMjIzRkE4IiAvPjxzdG9wIG9mZnNldD0iNTUlIiBzdG9wLWNvbG9yPSIjMkI1NkRGIiAvPjxzdG9wIG9mZnNldD0iMTAwJSIgc3RvcC1jb2xvcj0iIzQxN0JGRiIgLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgICA8bGluZWFyR3JhZGllbnQgaWQ9ImNycy1pdGwiIHgxPSI1MSIgeTE9IjY0IiB4Mj0iMTAwIiB5Mj0iMzYiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj4KICAgICAgPHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iI0U1RDRGRiIgLz48c3RvcCBvZmZzZXQ9IjU1JSIgc3RvcC1jb2xvcj0iI0E4OTFGRiIgLz48c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiM3OTc0RjciIC8+CiAgICA8L2xpbmVhckdyYWRpZW50PgogICAgPGxpbmVhckdyYWRpZW50IGlkPSJjcnMtaWwiIHgxPSI1MSIgeTE9IjY0IiB4Mj0iMTAwIiB5Mj0iMTUxIiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CiAgICAgIDxzdG9wIG9mZnNldD0iMCUiIHN0b3AtY29sb3I9IiM3OTU3RkEiIC8+PHN0b3Agb2Zmc2V0PSI1NSUiIHN0b3AtY29sb3I9IiNBRTdERkYiIC8+PHN0b3Agb2Zmc2V0PSIxMDAlIiBzdG9wLWNvbG9yPSIjRTdDRUZGIiAvPgogICAgPC9saW5lYXJHcmFkaWVudD4KICAgIDxsaW5lYXJHcmFkaWVudCBpZD0iY3JzLWliciIgeDE9IjEwMCIgeTE9IjE1MSIgeDI9IjE0NC41IiB5Mj0iMTE5IiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CiAgICAgIDxzdG9wIG9mZnNldD0iMCUiIHN0b3AtY29sb3I9IiM4NzZDRjUiIC8+PHN0b3Agb2Zmc2V0PSI2MCUiIHN0b3AtY29sb3I9IiNCQ0E0RkYiIC8+PHN0b3Agb2Zmc2V0PSIxMDAlIiBzdG9wLWNvbG9yPSIjRTRENEZGIiAvPgogICAgPC9saW5lYXJHcmFkaWVudD4KICAgIDxsaW5lYXJHcmFkaWVudCBpZD0iY3JzLXBhIiB4MT0iMTAwIiB5MT0iMzYiIHgyPSIxMzAiIHkyPSI3NS41IiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CiAgICAgIDxzdG9wIG9mZnNldD0iMCUiIHN0b3AtY29sb3I9IiNBOUExRkYiIC8+PHN0b3Agb2Zmc2V0PSIxMDAlIiBzdG9wLWNvbG9yPSIjN0M4MEY4IiAvPgogICAgPC9saW5lYXJHcmFkaWVudD4KICAgIDxsaW5lYXJHcmFkaWVudCBpZD0iY3JzLXBoIiB4MT0iMTAwIiB5MT0iMzYiIHgyPSIxNDQiIHkyPSI2OCIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPgogICAgICA8c3RvcCBvZmZzZXQ9IjAlIiBzdG9wLWNvbG9yPSIjRDdEMEZGIiAvPjxzdG9wIG9mZnNldD0iNTIlIiBzdG9wLWNvbG9yPSIjRjdGNEZGIiAvPjxzdG9wIG9mZnNldD0iMTAwJSIgc3RvcC1jb2xvcj0iI0ZGRkZGRiIgLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgPC9kZWZzPgoKICA8ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSg2NSAyNCkgc2NhbGUoMC45NSkiPgogICAgPHBhdGggZD0iTTEwMCAxNEwzMiA1M1Y5NkMzMiAxMjYgNTIgMTQ4IDEwMCAxNzRDMTI5LjggMTU3LjkgMTQ4LjggMTQzLjMgMTU5IDEyNy40TDEzMCAxMTAuNUwxMDAgMTI4TDcwIDExMC41Vjc1LjVMMTAwIDU4TDEzMCA3NS41TDE2OCA1M1oiIGZpbGw9IiMzQjVCRkYiIC8+CiAgICA8cGF0aCBkPSJNMTAwIDE0TDMyIDUzTDUxIDY0LjI1TDEwMCAzNloiIGZpbGw9InVybCgjY3JzLW90bCkiIC8+CiAgICA8cGF0aCBkPSJNMTAwIDE0TDE2OCA1M0wxNDkgNjQuMjVMMTAwIDM2WiIgZmlsbD0idXJsKCNjcnMtb3RyKSIgLz4KICAgIDxwYXRoIGQ9Ik0zMiA1M1Y5NkMzMiAxMjYgNTIgMTQ4IDEwMCAxNzRWMTUxQzY0IDEzMiA1MSAxMTkgNTEgMTAxVjY0LjI1WiIgZmlsbD0idXJsKCNjcnMtb2wpIiAvPgogICAgPHBhdGggZD0iTTEwMCAxNzRDMTI5LjggMTU3LjkgMTQ4LjggMTQzLjMgMTU5IDEyNy40TDE0NC41IDExOUMxMzcgMTMwIDEyNCAxMzguNCAxMDAgMTUxWiIgZmlsbD0idXJsKCNjcnMtb2JyKSIgLz4KICAgIDxwYXRoIGQ9Ik0xMDAgMzZMNTEgNjQuMjVMNzAgNzUuNUwxMDAgNThaIiBmaWxsPSJ1cmwoI2Nycy1pdGwpIiAvPgogICAgPHBhdGggZD0iTTUxIDY0LjI1VjEwMUM1MSAxMTkgNjQgMTMyIDEwMCAxNTFWMTI4TDcwIDExMC41Vjc1LjVaIiBmaWxsPSJ1cmwoI2Nycy1pbCkiIC8+CiAgICA8cGF0aCBkPSJNMTAwIDE1MUMxMjQgMTM4LjQgMTM3IDEzMCAxNDQuNSAxMTlMMTMwIDExMC41TDEwMCAxMjhaIiBmaWxsPSJ1cmwoI2Nycy1pYnIpIiAvPgogICAgPHBhdGggZD0iTTEwMCAzNkwxMzAgNzUuNUwxMDAgNThaIiBmaWxsPSJ1cmwoI2Nycy1wYSkiIC8+CiAgICA8cGF0aCBkPSJNMTAwIDM2TDE0OSA2NC4yNUwxMzAgNzUuNVoiIGZpbGw9InVybCgjY3JzLXBoKSIgLz4KICA8L2c+CgogIDx0ZXh0IHg9IjE2MCIgeT0iMjY4IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBmaWxsPSIjRjRGMkZGIiBmb250LWZhbWlseT0iJiMzOTtJbnRlciBUaWdodCYjMzk7LCAmIzM5O0ludGVyJiMzOTssICYjMzk7UGx1cyBKYWthcnRhIFNhbnMmIzM5Oywgc3lzdGVtLXVpLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjYwIiBmb250LXdlaWdodD0iNzAwIiBsZXR0ZXItc3BhY2luZz0iLTAuMDI1ZW0iPkNyZWRvcmE8L3RleHQ+Cjwvc3ZnPg==" width="106" height="106" alt="Credora" /></header>

        <section className="error-content">
          <h1 className="error-heading">404</h1>
          <div className="error-divider" aria-hidden="true" />
          <p className="error-message">
            The path may be broken, but the journey isn&apos;t. Let&apos;s get you back.
          </p>
        </section>
      </main>
    </>
  );
}