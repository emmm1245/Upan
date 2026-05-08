// 这个文件用于清洗 MinerU 页面文本里的图片占位符。
const OMITTED_IMAGE_TEXT = '【图片已省略】'
const MINERU_IMAGE_PLACEHOLDER_PATTERN = /\[图片[:：]\s*images[\\/][^\]\r\n]+\]/g

export function omitMineruImagePlaceholders(content: string) {
  return content.replace(MINERU_IMAGE_PLACEHOLDER_PATTERN, OMITTED_IMAGE_TEXT)
}
