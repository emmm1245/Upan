// 这个文件用于统一处理英语文章里的生词高亮偏好和正文渲染。
import { readBooleanPreference, writeBooleanPreference } from './storage'

const ENGLISH_ARTICLE_HIGHLIGHT_KEY = 'upan.english.article.highlight-words'

export function readEnglishArticleHighlightPreference() {
  return readBooleanPreference(ENGLISH_ARTICLE_HIGHLIGHT_KEY, false)
}

export function writeEnglishArticleHighlightPreference(value: boolean) {
  writeBooleanPreference(ENGLISH_ARTICLE_HIGHLIGHT_KEY, value)
}

export function renderEnglishArticleParagraph(paragraph: string, selectedWords: string[], highlightWords: boolean) {
  const escapedParagraph = escapeHtml(paragraph)

  if (!highlightWords || selectedWords.length === 0) {
    return escapedParagraph
  }

  const sortedWords = [...selectedWords].sort((left, right) => right.length - left.length)
  let rendered = escapedParagraph

  for (const word of sortedWords) {
    const escapedWord = escapeRegExp(word)
    rendered = rendered.replace(new RegExp(`\\b(${escapedWord})\\b`, 'gi'), '<strong>$1</strong>')
  }

  return rendered
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
