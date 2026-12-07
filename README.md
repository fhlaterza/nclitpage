This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Emissão de NFS-e na Área do Cliente

Emissão iniciada pelo administrador em /cliente. A competência fiscal é o dia da emissão em Brasília. O mês da prestação é selecionado no formulário. A aplicação mantém uma emissão por tomador, mês de prestação e ambiente. Confirme no portal se uma nota já foi emitida manualmente para esse mês antes de transmitir.

Configure somente no servidor, em armazenamento de segredos:

- NFSE_ENVIRONMENT com o valor test para Produção Restrita.
- NFSE_CERTIFICATE_PEM com o certificado ICP-Brasil da NCL IT e, quando necessário, a cadeia intermediária após o certificado.
- NFSE_PRIVATE_KEY_PEM com a chave privada correspondente. O cadastro deve permanecer fora do Git e do navegador. Os campos PEM aceitam quebras de linha reais ou representadas por barra invertida e n.
- NFSE_DPS_SERIES com uma série de 1 a 49999 reservada para a integração e sem numeração previamente utilizada. Os números são alocados em nfseCounters no MongoDB, por série e ambiente. Preserve esse controle em migrações e restaurações.

Valide as duas operações no ambiente de testes antes de configurar production. O XML autorizado fica disponível na área administrativa. O PDF atual é um espelho para conferência. O DANFSe padronizado ainda exige implementação e validação conforme a Nota Técnica 008/2026.

Em caso de resposta incerta, use Consultar emissão pendente. A consulta recupera a NFS-e pelo identificador da DPS e pela chave de acesso. Se a SEFIN não devolver a nota, confira a situação no portal antes de tomar qualquer ação sobre o registro pendente.

Referências oficiais: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/

### Histórico de transmissões

O MongoDB guarda as tentativas da aplicação em nfseTransmissionLogs. Cada documento tem ambiente, tomador, referência, identificador da DPS, datas UTC de início e término, JSON do pedido e corpo original da resposta com código HTTP. O pedido só é enviado depois que a tentativa foi registrada. Falhas de transporte registram o erro; tentativas interrompidas podem permanecer como started. A coleção contém dados fiscais e deve ficar limitada a usuários autorizados do banco.
