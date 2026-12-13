# Nestar

Nestar — NestJS va TypeScript asosidagi monorepo. Unda HTTP va GraphQL so‘rovlariga javob beradigan API hamda alohida batch ilovasi bor.

## MongoDB sozlamasi

Loyiha papkasida `.env.example` nusxasini `.env` nomi bilan saqlang. `MONGODB_URI`ga API uchun mo‘ljallangan MongoDB ulanish manzilini kiriting. Atlas ishlatsangiz, URI’da baza nomi (`Nestar`) va baza foydalanuvchisining ma’lumotlari bo‘lsin. `.env` Git tomonidan e’tiborga olinmaydi.

API birinchi navbatda `MONGODB_URI`ni ishlatadi. Avvalgi sozlamalar bilan `MONGO_DEV` ishlaydi. `NODE_ENV=production` bo‘lsa, API uning o‘rniga `MONGO_PROD`ni o‘qiydi.

API uchun `JWT_SECRET`ga kamida 32 baytli tasodifiy maxfiy kalit kiriting. `SECRET_TOKEN` va `SECRE_TOKEN` nomlari ham ishlaydi.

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

GraphQL’dagi `signup` yangi oddiy foydalanuvchini ro‘yxatdan o‘tkazadi. `login` parolni tekshiradi. Ikkala amal ham `accessToken` qaytaradi. Himoyalangan so‘rovlarga `Authorization: Bearer <token>` sarlavhasini qo‘shing. `checkAuth` tokenni, `checkAuthRoles` a’zoning joriy rolini tekshiradi. Parollar MongoDB’ga xeshlangan holda yoziladi.

- `getMember(memberId)` ochiq profilni qaytaradi. Tizimga kirgan foydalanuvchining har bir profilga birinchi tashrifi hisoblanadi. Ko‘rishlarni yozish uchun MongoDB Atlas yoki tranzaksiyalarni qo‘llaydigan replica set kerak.
- `getAgents(input)` faol agentlarni sahifalab qaytaradi. `search: {}` bilan ham so‘rash mumkin. `getAllMembersByAdmin(input)` adminlar uchun a’zolarni roli, holati va nikiga qarab qidiradi.
- `updateMember(input)` foydalanuvchiga o‘z profilini yangilash imkonini beradi. `updateMemberByAdmin(input)` orqali admin a’zoning rolini va holatini ham yangilay oladi.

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

## Testlar

```sh
npm test
npm run test:e2e
npm run lint
```

E2E testlari vaqtinchalik sinov ma’lumotlari bilan ishlaydi.
