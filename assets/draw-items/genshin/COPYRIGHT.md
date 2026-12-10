# 原神抽卡图标版权声明

本目录中《原神》（Genshin Impact）的游戏图标及美术资源版权归游戏开发商米哈游（miHoYo）所有。
图片用于在 Gacha Hub 的抽卡记录中识别物品，资源版权由原权利人保留，独立于本项目代码的 MIT 许可证。

角色图标取自资源索引所列的 [Genshin Impact Resources Drive](https://drive.google.com/drive/folders/1UNxQ_tP9ZtuLaWVgoAGiXIGbIBuZjq_L)，
使用其中的[常规头像](https://drive.google.com/drive/folders/1Af62tBKE1HGDWI0tDzAHD93G7bzTx6pT)
文件夹，覆盖 [Yatta 图鉴](https://gi.yatta.top/api/v2/en/avatar) 中全部 4/5 星头像条目
（按物品 ID 去重后共 126 个，包含埃洛伊、旅行者与试炼木偶，不含皮肤外观）。

武器图标取自 [HoYo.Gacha](https://github.com/lgou2w/HoYo.Gacha) 公开的卡池物品图标服务
（`https://hoyo-gacha-v1.lgou2w.com`），覆盖其 `GachaMetadata.json` 中全部 252 个原神武器条目，
包括 1、2 星初级武器与卡池内 3–5 星武器。

武器类型兜底图标取自资源索引中 [Gacha UI](https://drive.google.com/drive/folders/1w0fZuVL0mxCnnlaPMSdv3FY8XfBDpTZV)
下的 [Weapon Type Icons](https://drive.google.com/drive/folders/1rOGM9VCb4Cq2TTmHyHX0TAcoYZDHL3Sp) 文件夹
（`UI_GachaTypeIcon_*.png`），对应单手剑、双手剑、长柄武器、法器与弓五种类型，
仅在物品没有专属图标时显示。类型图标同样缩放至最长边 72 像素并转换为 WebP。

角色与武器图标的物品 ID 与原始图标名依据 [UIGF 物品字典](https://api.uigf.org/dict/genshin/en.json)核对。
物品图标按原神物品 ID 命名，图片等比缩放至最长边 72 像素并转换为 WebP；`item-icon-map.json`
记录每个物品 ID 对应的文件名，供打包和测试核对。类型图标按武器类别命名，同样缩放为 72 像素 WebP。
