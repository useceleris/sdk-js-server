// Fixed synthetic vectors generated independently with Python json, base64, hmac and hashlib.sha256.
export const signingVectors = [
  {
    name: "scoped",
    clientId: "synthetic-client",
    signingSecret: "synthetic-secret",
    timestamp: 123456789,
    claims: {
      channels: {
        kind: "restricted",
        references: ["room-1"],
      },
      permissions: {
        kind: "restricted",
        segments: [
          {
            segmentId: "messages",
            read: true,
            write: false,
          },
        ],
      },
    },
    payloadJson:
      '{"timestamp":123456789,"channel_references":["room-1"],"token_permission":[{"segment_id":"messages","read":true,"write":false}],"replay":false,"allow_echo":false}',
    digestHex:
      "ea6315e95b511dae602d89c5254f929a7f82ab089e5beadb037251403eb24972",
    expected: {
      payload:
        "eyJ0aW1lc3RhbXAiOjEyMzQ1Njc4OSwiY2hhbm5lbF9yZWZlcmVuY2VzIjpbInJvb20tMSJdLCJ0b2tlbl9wZXJtaXNzaW9uIjpbeyJzZWdtZW50X2lkIjoibWVzc2FnZXMiLCJyZWFkIjp0cnVlLCJ3cml0ZSI6ZmFsc2V9XSwicmVwbGF5IjpmYWxzZSwiYWxsb3dfZWNobyI6ZmFsc2V9",
      signature:
        "c3ludGhldGljLWNsaWVudDplYTYzMTVlOTViNTExZGFlNjAyZDg5YzUyNTRmOTI5YTdmODJhYjA4OWU1YmVhZGIwMzcyNTE0MDNlYjI0OTcy",
    },
  },
  {
    name: "all",
    clientId: "synthetic-client",
    signingSecret: "synthetic-secret",
    timestamp: 123456789,
    claims: {
      channels: {
        kind: "all",
      },
      permissions: {
        kind: "all",
        read: true,
        write: true,
      },
      replay: true,
      allowEcho: true,
    },
    payloadJson:
      '{"timestamp":123456789,"channel_references":null,"token_permission":{"read":true,"write":true},"replay":true,"allow_echo":true}',
    digestHex:
      "b331d68df6ca8ba989ce6ad17668bda1f9a9a1346c323c0e4289f164d324b155",
    expected: {
      payload:
        "eyJ0aW1lc3RhbXAiOjEyMzQ1Njc4OSwiY2hhbm5lbF9yZWZlcmVuY2VzIjpudWxsLCJ0b2tlbl9wZXJtaXNzaW9uIjp7InJlYWQiOnRydWUsIndyaXRlIjp0cnVlfSwicmVwbGF5Ijp0cnVlLCJhbGxvd19lY2hvIjp0cnVlfQ==",
      signature:
        "c3ludGhldGljLWNsaWVudDpiMzMxZDY4ZGY2Y2E4YmE5ODljZTZhZDE3NjY4YmRhMWY5YTlhMTM0NmMzMjNjMGU0Mjg5ZjE2NGQzMjRiMTU1",
    },
  },
  {
    name: "deny-all",
    clientId: "synthetic-client",
    signingSecret: "synthetic-secret",
    timestamp: 123456789,
    claims: {
      channels: {
        kind: "restricted",
        references: ["room-1"],
      },
      permissions: {
        kind: "restricted",
        segments: [],
      },
    },
    payloadJson:
      '{"timestamp":123456789,"channel_references":["room-1"],"token_permission":[],"replay":false,"allow_echo":false}',
    digestHex:
      "4c28e3f5b01cc7a674c77e94a65629320c2e1b663799180e1b72b5f37ad224d0",
    expected: {
      payload:
        "eyJ0aW1lc3RhbXAiOjEyMzQ1Njc4OSwiY2hhbm5lbF9yZWZlcmVuY2VzIjpbInJvb20tMSJdLCJ0b2tlbl9wZXJtaXNzaW9uIjpbXSwicmVwbGF5IjpmYWxzZSwiYWxsb3dfZWNobyI6ZmFsc2V9",
      signature:
        "c3ludGhldGljLWNsaWVudDo0YzI4ZTNmNWIwMWNjN2E2NzRjNzdlOTRhNjU2MjkzMjBjMmUxYjY2Mzc5OTE4MGUxYjcyYjVmMzdhZDIyNGQw",
    },
  },
  {
    name: "unicode-zero",
    clientId: "client-雪",
    signingSecret: "secret-雪",
    timestamp: 123456789,
    claims: {
      channels: {
        kind: "all",
      },
      permissions: {
        kind: "restricted",
        segments: [
          {
            segmentId: "雪",
            read: false,
            write: true,
          },
        ],
      },
      reference: "身分",
      replay: {
        lookbackMs: 0,
      },
    },
    payloadJson:
      '{"timestamp":123456789,"reference":"身分","channel_references":null,"token_permission":[{"segment_id":"雪","read":false,"write":true}],"replay":0,"allow_echo":false}',
    digestHex:
      "20ff9453cc6af6e4373fee67bc0cd8019dc3f29b3df484fb5e997b3048734f75",
    expected: {
      payload:
        "eyJ0aW1lc3RhbXAiOjEyMzQ1Njc4OSwicmVmZXJlbmNlIjoi6Lqr5YiGIiwiY2hhbm5lbF9yZWZlcmVuY2VzIjpudWxsLCJ0b2tlbl9wZXJtaXNzaW9uIjpbeyJzZWdtZW50X2lkIjoi6ZuqIiwicmVhZCI6ZmFsc2UsIndyaXRlIjp0cnVlfV0sInJlcGxheSI6MCwiYWxsb3dfZWNobyI6ZmFsc2V9",
      signature:
        "Y2xpZW50LembqjoyMGZmOTQ1M2NjNmFmNmU0MzczZmVlNjdiYzBjZDgwMTlkYzNmMjliM2RmNDg0ZmI1ZTk5N2IzMDQ4NzM0Zjc1",
    },
  },
  {
    name: "replay-max",
    clientId: "synthetic-client",
    signingSecret: "synthetic-secret",
    timestamp: 123456789,
    claims: {
      channels: {
        kind: "all",
      },
      permissions: {
        kind: "all",
        read: false,
        write: false,
      },
      replay: {
        lookbackMs: 4294967295,
      },
    },
    payloadJson:
      '{"timestamp":123456789,"channel_references":null,"token_permission":{"read":false,"write":false},"replay":4294967295,"allow_echo":false}',
    digestHex:
      "b68fa9050eb3486bf3177d6efe4ac08aa9135259d5dac3f6c10b5fe99111ece7",
    expected: {
      payload:
        "eyJ0aW1lc3RhbXAiOjEyMzQ1Njc4OSwiY2hhbm5lbF9yZWZlcmVuY2VzIjpudWxsLCJ0b2tlbl9wZXJtaXNzaW9uIjp7InJlYWQiOmZhbHNlLCJ3cml0ZSI6ZmFsc2V9LCJyZXBsYXkiOjQyOTQ5NjcyOTUsImFsbG93X2VjaG8iOmZhbHNlfQ==",
      signature:
        "c3ludGhldGljLWNsaWVudDpiNjhmYTkwNTBlYjM0ODZiZjMxNzdkNmVmZTRhYzA4YWE5MTM1MjU5ZDVkYWMzZjZjMTBiNWZlOTkxMTFlY2U3",
    },
  },
] as const;
