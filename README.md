# Copiar imagem do Instagram

Extensão Manifest V3 para Chrome. No Instagram, adiciona um ícone branco de câmera depois da contagem de compartilhamentos para copiar a foto visível e a opção **Copiar imagem** no menu de três pontos. No IMDb, adiciona **Copiar imagem** ao menu nativo do botão direito sobre uma imagem.

O ícone da câmera também identifica a extensão no Chrome. A interface segue o idioma do navegador quando há tradução disponível (inglês, português, espanhol, francês, alemão, italiano, japonês e chinês simplificado); outros idiomas usam inglês.

## Instalação no Chrome

1. Abra `chrome://extensions`.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione esta pasta do projeto.
5. Atualize a aba do Instagram que já estava aberta.

## Limitações

- O botão de câmera na linha de ações copia a imagem principal do post.
- A opção **Copiar imagem** nos três pontos usa a mesma rotina do botão de câmera e não exibe ícone.
- No IMDb, **Copiar imagem** também funciona quando o visualizador da imagem não é reconhecido pelo Chrome como um elemento de imagem.
- Vídeos, imagens desenhadas em canvas e conteúdo sem elemento `<img>` continuam fora do menu nativo de imagem.


