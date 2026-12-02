import assert from "node:assert/strict";
import test from "node:test";
import { pdfDeJpegs } from "./boletim-pdf.ts";

const JPEG = Uint8Array.from(
  atob(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxISEhUQEhIVFhUVFRUVFRUVFRUVFRUWFxUVFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGhAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAEAAQMBIgACEQEDEQH/xAAbAAABBQEBAAAAAAAAAAAAAAADAAIEBQYBB//EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AfwD/2Q==",
  ),
  (caractere) => caractere.charCodeAt(0),
);

test("o pdf do boletim abre com catálogo e uma página por fatia", () => {
  const pdf = pdfDeJpegs(
    [
      { bytes: JPEG, largura: 8, altura: 8 },
      { bytes: JPEG, largura: 8, altura: 4 },
    ],
    "CEMOA · boletim 18/11/2026",
  );
  const texto = new TextDecoder().decode(pdf);
  assert.equal(texto.startsWith("%PDF-1.4"), true);
  assert.match(texto, /\/Type \/Catalog/);
  assert.match(texto, /\/Count 2/);
  assert.match(texto, /1\/2/);
  assert.match(texto, /2\/2/);
  assert.match(texto, /startxref/);
  assert.equal(texto.trimEnd().endsWith("%%EOF"), true);
});
