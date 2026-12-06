# Nestar

Nestar — NestJS va TypeScript asosidagi monorepo. Unda HTTP va GraphQL so‘rovlariga javob beradigan API hamda alohida batch ilovasi bor.

## MongoDB sozlamasi

Loyiha papkasida `.env.example` nusxasini `.env` nomi bilan saqlang. `MONGODB_URI`ga API uchun mo‘ljallangan MongoDB ulanish manzilini kiriting. Atlas ishlatsangiz, URI’da baza nomi (`Nestar`) va baza foydalanuvchisining ma’lumotlari bo‘lsin. `.env` Git tomonidan e’tiborga olinmaydi.

API birinchi navbatda `MONGODB_URI`ni ishlatadi. Avvalgi sozlamalar bilan `MONGO_DEV` ishlaydi. `NODE_ENV=production` bo‘lsa, API uning o‘rniga `MONGO_PROD`ni o‘qiydi.

## Ishga tushirish

Loyiha papkasida bog‘liqliklarni o‘rnating va API’ni ishga tushiring.

```sh
npm ci
npm run start:dev
```

API odatda `http://localhost:3000` manzilida ishlaydi. Portni `PORT_API` orqali belgilash mumkin.

| Manzil | Javob |
| --- | --- |
| `GET /` | API salomlashuv xabari |
| `GET /health` | API HTTP so‘roviga javob bersa, `200 OK` va `{"status":"ok"}` |
| `/graphql` | GraphQL. Sinab ko‘rish uchun `{ sayHello }` so‘rovini yuboring. |

## A’zo amallari

GraphQL’dagi `signup` yangi oddiy foydalanuvchini ro‘yxatdan o‘tkazadi. `login` parolni tekshirib, a’zo profilini qaytaradi. Parollar MongoDB’ga xeshlangan holda yoziladi. Bu versiyada `login` sessiya tokeni bermaydi.

Postman’dagi `Login` va `SignUp` so‘rovlari uchun mahalliy muhitda `memberNick`, `memberPassword` va `memberPhone` o‘zgaruvchilarini belgilang.

## Batch ilovasi

API va batch ilovasini bir vaqtda ishga tushirganda ularga turli portlar bering. Batch’ni `3001` portida ishga tushirish uchun PowerShell’da alohida terminal oching.

```powershell
$env:PORT_BATCH = '3001'
npm run start:dev:batch
```

Bash yoki Zsh’da quyidagi buyruqni ishlating.

```sh
PORT_BATCH=3001 npm run start:dev:batch
```

## Yig‘ish

```sh
npm run build
npm run build -- nestar-batch
```

Birinchi buyruq API’ni, ikkinchisi batch ilovasini yig‘adi.
