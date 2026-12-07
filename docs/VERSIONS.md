# Versions

Môi trường tái lập kết quả: Docker image `editly-ct:local` (`docker/Dockerfile`).

| Thành phần         | Phiên bản                                                        |
| ------------------ | ---------------------------------------------------------------- |
| Editly             | `dc46674052eacd15ef6e0f563a58eb378b3804ad` (0.15.0-rc.1)         |
| Editly native deps | canvas 2.11.2, gl 8.1.6                                          |
| Base image         | `node:22-bookworm`                                               |
| Node.js (Docker)   | 22.23.5                                                          |
| pnpm               | 12.6.0                                                           |
| FFmpeg / FFprobe   | 5.1.9 (Debian bookworm)                                          |
| TypeScript         | 5.9.3                                                            |
| Vitest             | 3.2.7                                                            |
| Zod                | 3.25.76                                                          |
| Sharp              | 0.35.5                                                           |

Mỗi branch mutant là một commit trên commit Editly ở trên, tạo lại từ `mutants/*.patch` bằng
`bash mutants/create.sh`. Vị trí từng lỗi ghi trong `mutants/mutants.json`.
