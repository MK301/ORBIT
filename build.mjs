import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';

await mkdir('dist',{recursive:true});
const html=await readFile('index.html','utf8');
await writeFile('dist/index.html',html.replace('<body>','<body data-cloud>'));
for(const name of ['app.js','ui.css'])await copyFile(name,`dist/${name}`);
