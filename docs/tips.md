# vim 小技巧

<!--toc:start-->

- [vim 小技巧](#vim-小技巧)
  - [除了 ci, yi, ca 以外還可以 ca, ya, va](#除了-ci-yi-ca-以外還可以-ca-ya-va)
  - [逐筆修改某個 wording](#逐筆修改某個-wording)
  - [單檔案的 replace 文字](#單檔案的-replace-文字)
  - [回到行首](#回到行首)
  - [g 開頭系列](#g-開頭系列)
  - [insert mode 時好用](#insert-mode-時好用)
  - [利用 visual mode 搭配 o 來移動](#利用-visual-mode-搭配-o-來移動)
  - [t 的用途](#t-的用途)
  - [指令模式的時候會用到](#指令模式的時候會用到)
  - [flash.nvim 的選取技巧](#flashnvim-的選取技巧)
  - [Java 相關](#java-相關)

<!--toc:end-->

放一些我還不熟或好用但我沒發現的招數

## 除了 ci, yi, ca 以外還可以 ca, ya, va

`vi{` 是選到 `{` 內容，`va{` 是包含 `{` 也會選到，以此類推。

## 逐筆修改某個 wording

- 用 `*` + `N` 選好要修改的字
- cgn 編輯文字
- `.` 或 `5.` 重複多次

## 單檔案的 replace 文字

`:%s/<ooo>/<xxx>/<config>` 最基本的，要變體的話 `config` 那邊可以加

- `g` 那行的全都換，預設只換那行的第一個
- `I` 忽略大小寫

## 回到行首

原本我都用 `0` 來跳回去，但這個的問題是不會停在 code 上而是整行的第 0 個位置

```ts
function add(a, b) {
  // 假設 @ = 游標位置，這時按下 0 會回到最前面，而不是 "r" 身上
  return a + b@
}
```

這時可以用 `_` 或 `^` 跳過去（不過還不太習慣，感覺要適應一下）

後來覺得用 `0 + w` 好像也可以達到一樣的效果，按起來也比較順

## g 開頭系列

- `gi` 可以跳回上次 insert 的位置繼續 insert
- `g;` 可以跳回上次 edit 過的位置

## insert mode 時好用

- `<C-r> 0` 貼上剛剛複製的內容，只有 yank 的會算進去，不會被 `d` 或 `c` 的給污染到
- `<C-r> =` 可以就地算數

## 利用 visual mode 搭配 o 來移動

`o `可以讓選取模式時的時候把游標移到 start / end 的位置，在 HTML (JSX) 的時候好用（tag 沒辦法用 `]}` 或 `])` 的方式去跳轉）

例如這個範例我可以先用 `vit` 選取 `Stack` 內的範圍，在用 `o` 去把游標移動到 start 或 end 的方式去移動游標

```jsx
<Stack direction="row" spacing={2}>
  <SidebarTrigger />
  <FormSafeButton size="icon" variant="ghost">
    <Search />
  </FormSafeButton>
</Stack>
```

## t 的用途

如果我想改 `b, c`，可以把游標停在 `b` 上然後用 `ct(` 去清掉後面但不會動到 `)` 的方式來修改

```js
function foo(a, b, c) {
  return a + b + c
}
```

## 指令模式的時候會用到

- `Ctrl-b` 移到行首
- `Ctrl-e` 移到行尾
- `Ctrl-u` 刪除前面有所有文字（跟 terminal 的一樣）
- `Ctrl-w` 刪除前一個單字（跟 terminal 的一樣）
- `Ctrl-f` 進入 window 模式，打很長的那種可以使用

## flash.nvim 的選取技巧

1. operator + S + 標籤，例如 `yS`、`cS`、`ds`、`gcS`
2. 盡量拿來選非 text object 的東西，像是 `if`、`code block`、`jsx` 等等
3. 複製別邊的東西進來用，`yR` 後再選範圍

## Java 相關

- `JdtWipeDataAndRestart` lsp 的功能怪怪的時候通常是 cache 的關係，跑這個重新產一份
- `JavaUpdateProject` 模擬 IntelliJ maven reload 的功能
