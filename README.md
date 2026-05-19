# GitHub Proxy with Cloudflare Workers

使用 Cloudflare Workers 自建 GitHub Proxy，用來加速 GitHub Pages 圖片或其他 GitHub 靜態資源的載入速度。

GitHub Pages 雖然可以直接提供圖片與檔案，但跨區域存取時速度可能不穩定。這支 Worker 會代理 GitHub 相關 URL，並加上 CORS header，讓靜態資源可以透過 Cloudflare 節點就近取得。

## 功能

- 代理 GitHub releases、archive、raw、blob、gist、tags 等 URL
- 將 GitHub blob URL 轉成 raw URL
- 可選擇將分支檔案導向 jsDelivr CDN
- 支援白名單限制，只允許指定路徑通過
- 提供基本 CORS header，方便前端直接取用

## 設定

主要設定在 [index.js](index.js) 檔案開頭：

| 變數                 | 說明                                |
| -------------------- | ----------------------------------- |
| `ASSET_URL`          | fallback 靜態資源來源               |
| `DEFAULT_PREFIX`     | Worker 路徑前綴，例如 `/` 或 `/gh/` |
| `DEFAULT_JSDELIVR`   | 是否使用 jsDelivr CDN，`0` 為關閉   |
| `DEFAULT_WHITE_LIST` | 白名單，空陣列表示全部放行          |

## 部署

用 Cloudflare Workers 自建 GitHub Proxy，首先到 [https://workers.cloudflare.com](https://workers.cloudflare.com) 註冊帳號，登入後可以在後台儀表板中，

接著在選單中找到 `Workers & Pages`，點選 `Create Application` 建立專案。

![1 create application](https://files.poychang.net/storage/speed-up-github-pages-image-loading/1-create-application.png)

建立的過程中，我們可以先選 `Start with Hello World` 範本，然後為這個 Worker 專案設定一個網域名稱，最後點選 `Deploy`。
![2 start with hello world](https://files.poychang.net/storage/speed-up-github-pages-image-loading/2-start-with-hello-world.png)

![3 set worker name](https://files.poychang.net/storage/speed-up-github-pages-image-loading/3-set-worker-name.png)

這時會回到後台儀表板中，點選 `Edit code` 來編輯這個 Worker 的程式碼。

![4 edit code](https://files.poychang.net/storage/speed-up-github-pages-image-loading/4-edit-code.png)

在編輯器中，將下面所提供的程式碼，替換掉部分設定值後，貼到 Worker 的程式碼中。在這個編輯畫面中，你可以先從右邊試試看要執行的網址是否符合預期，如果一切正常，就可以點選 `Deploy` 來部署這個 Worker。

![5 paste code](https://files.poychang.net/storage/speed-up-github-pages-image-loading/5-paste-code.png)


## 參考

- [加速 GitHub Pages 圖片載入速度](https://blog.poychang.net/speed-up-github-pages-image-loading/)