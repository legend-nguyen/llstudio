# Nguồn nhạc

File nhạc gốc không nằm trong git mà ở bucket, dưới `music-src/` (cần `S3_*` trong `.env`): `npm run music:pull` tải file còn thiếu về
trước khi dựng; thêm hoặc thay file thì chạy `npm run music:push`.

`npm run music:build` chỉ dựng nhạc khi **mọi** file trong `assets-src/music/<chủ đề>/` có một dòng ở bảng dưới
(cột `file` = `<chủ đề>/<tên file>`, chủ đề: playroom, sea, nature, wedding, love, winter, tet). Nguồn phải là link http(s).
Chỉ dòng trong bảng được đọc; không dùng ký tự `|` trong ô.

| file | title | artist | license | source |
| --- | --- | --- | --- | --- |
| wedding/wedding.mp3 | Wedding | AtlasAudio | Pixabay Content License | https://pixabay.com/vi/music/l%E1%BB%85-c%C6%B0%E1%BB%9Bi-wedding-645071/ |
| playroom/playroom.mp3 | Whimsical Music| echoes_of_lumen | Pixabay Content License | https://pixabay.com/vi/music/giai-%C4%91i%E1%BB%87u-tr%E1%BA%BB-em-vui-v%E1%BA%BB-whimsical-music-595717/np |
| sea/sea.mp3 | Do You Feel Me (Summer House) | CloudSystem | Pixabay Content License | https://pixabay.com/vi/music/c%C4%83n-nh%C3%A0-do-you-feel-me-summer-house-648845/ |
| nature/natural.mp3 | Nature Cinematic | leberch | Pixabay Content License | https://pixabay.com/vi/music/c%E1%BB%95-%C4%91i%E1%BB%83n-hi%E1%BB%87n-%C4%91%E1%BA%A1i-nature-cinematic-512537/ |
| love/love.mp3 | Rose | kawaiiwork | Pixabay Content License | https://pixabay.com/vi/music/nh%E1%BB%8Bp-%C4%91%E1%BA%ADp-rose-227246/ |

| playroom/playroom2.mp3 | Happy Rock | Top-Flow | Pixabay Content License | https://pixabay.com/vi/music/t%C3%ADnh-t%C3%ACnh-happy-rock-165132/ |

| winter/winter.mp3 | We Wish You A Merry Christmas | NastelBom | Pixabay Content License | https://pixabay.com/vi/music/gi%C3%A1ng-sinh-we-wish-you-a-merry-christmas-643250/ |

| tet/tet.mp3 | Tet dong day instrumental music dance | u_v59eytblko | Pixabay Content License | https://pixabay.com/vi/music/trung-qu%E1%BB%91c-002-n%E1%BB%81n-t%E1%BA%BFt-%C4%91%C3%B4ng-%C4%91%E1%BA%A7y-463923/ |