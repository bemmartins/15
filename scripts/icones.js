// npm run icones
// 1. Se existir um logo.jpg na raiz do projeto, move para public/assets/logo.jpg
// 2. Gera os ícones do PWA (192 e 512 px, normais e "maskable") a partir do logo.
const fs = require('fs');
const path = require('path');
const { Jimp } = require('jimp');

const RAIZ = path.join(__dirname, '..');
const ASSETS = path.join(RAIZ, 'public', 'assets');
const ICONES = path.join(ASSETS, 'icones');
const LOGO = path.join(ASSETS, 'logo.jpg');
const ROSA_CLARO = 0xffdcf1ff;

async function main() {
  const naRaiz = path.join(RAIZ, 'logo.jpg');
  if (fs.existsSync(naRaiz)) {
    fs.mkdirSync(ASSETS, { recursive: true });
    fs.copyFileSync(naRaiz, LOGO);
    fs.unlinkSync(naRaiz);
    console.log('✔ logo.jpg movido para public/assets/logo.jpg');
  }
  if (!fs.existsSync(LOGO)) {
    console.error('✖ Não encontrei o logo. Coloque o arquivo logo.jpg na raiz do projeto e rode de novo.');
    process.exit(1);
  }
  fs.mkdirSync(ICONES, { recursive: true });
  const logo = await Jimp.read(LOGO);

  for (const tamanho of [192, 512]) {
    // Ícone normal: logo recortado em quadrado
    const normal = logo.clone().cover({ w: tamanho, h: tamanho });
    await normal.write(path.join(ICONES, `icone-${tamanho}.png`));

    // Ícone "maskable": logo com margem de segurança sobre fundo rosa claro
    const fundo = new Jimp({ width: tamanho, height: tamanho, color: ROSA_CLARO });
    const interno = Math.round(tamanho * 0.72);
    const miolo = logo.clone().contain({ w: interno, h: interno });
    fundo.composite(miolo, Math.round((tamanho - interno) / 2), Math.round((tamanho - interno) / 2));
    await fundo.write(path.join(ICONES, `icone-maskable-${tamanho}.png`));
  }
  const apple = logo.clone().cover({ w: 180, h: 180 });
  await apple.write(path.join(ICONES, 'apple-touch-icon.png'));
  console.log('✔ Ícones gerados em public/assets/icones/');
}

main().catch((e) => { console.error('Erro ao gerar ícones:', e.message); process.exit(1); });
