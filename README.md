# editly-combinatorial-testing

Demo kiểm thử tổ hợp (t-way testing) trên [Editly](https://github.com/mifi/editly) (submodule `editly/`): sinh bộ test bằng IPOG, đo độ phủ t-way, chạy trên Editly main branch và đo khả năng phát hiện lỗi bằng mutant.

## Hướng dẫn chạy

```bash
pnpm install
pnpm cli model                 # 11 tham số, 110.592 tổ hợp, 25.056 hợp lệ
pnpm cli generate --t 2        # bộ pairwise: 33 test, phủ 100% cặp
pnpm cli coverage

docker compose build qc
bash mutants/create.sh         # tạo branch mut-01..mut-07 trong editly/
./experiment.sh                # chạy 5 bộ trên main + 7 mutant (~32 phút), ghi runs/report/index.html
```

## Kết quả

| Bộ            | Số test | Phủ 2-way | Phủ 3-way | Mutant phát hiện | Lỗi thật `bug-01` |
| ------------- | ------- | --------- | --------- | ---------------- | ----------------- |
| t1            | 7       | 44,2%     | 18,1%     | 1/7              | không             |
| t2            | 33      | 100%      | 65,4%     | 7/7              | không             |
| t2-s8         | 29      | 100%      | 67,5%     | 5/7              | có                |
| random-n33-s1 | 33      | 90,7%     | 62,3%     | 5/7              | có                |
| t3            | 135     | 100%      | 100%      | 7/7              | có                |

Không có fail sai trên Editly gốc. `bug-01` là lỗi thật của Editly do 3 tham số tương tác
(`editly/src/parseConfig.ts:191`): clip ngắn hơn video thì hình bị cắt nhưng tiếng giữ nguyên.

## Lỗi dùng để đánh giá

Danh sách đầy đủ ở `mutants/mutants.json.` Điều kiện kích hoạt ở `src/ct/triggers.ts`.

| Id     | Lỗi                                     | Kích hoạt khi                        |
| ------ | --------------------------------------- | ------------------------------------ |
| mut-01 | thời lượng video bỏ qua `cutFrom`       | video × cutFrom > 0 × duration auto  |
| mut-02 | fps mặc định cố định 25                 | fps auto × video 30 fps × MP4        |
| mut-03 | co giãn `contain` tính ngược            | video × contain × khung khác tỉ lệ   |
| mut-04 | vẽ layer theo thứ tự ngược              | overlay × layer chính khác màu       |
| mut-05 | bỏ qua `outputVolume: 0`                | outputVolume 0 × nhạc nền            |
| mut-06 | phát clip theo thứ tự ngược             | 2 clip                               |
| mut-07 | GIF lấy fps của video thay vì 10        | GIF × fps auto × video               |
| bug-01 | lỗi thật: tiếng không được tăng tốc     | video dài hơn clip × duration × tiếng gốc |

## Cấu trúc thư mục

```text
src/ct/          kiểm thử tổ hợp thuần: mô hình, IPOG, random, độ phủ, triggers, khoanh vùng
src/editly/      kết nối Editly: mapper (dòng → test + oracle), spec, chạy Editly và test
src/validators/  kiểm tra video output
src/analysis/    metrics, khoanh vùng theo kết quả chạy, báo cáo HTML
tests/           editly/ (harness chạy bộ test), unit/ (unit testing)
mutants/         mutations, chèn lỗi vào editly
fixtures/        
runs/            lưu kết quả chạy
experiment.sh    chạy toàn bộ thực nghiệm
```
