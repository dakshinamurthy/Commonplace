import { describe, expect, it } from 'vitest'
import { categoryOf, keepCategory, withoutCategory } from './category'

describe('UT-09 category tags', () => {
  const tags = ['slowfoodsunday', 'recipes', 'category:recipes']

  it('reads the category and hides it from the editable tags', () => {
    expect(categoryOf(tags)).toBe('recipes')
    expect(categoryOf(['a'])).toBeUndefined()
    expect(withoutCategory(tags)).toEqual(['slowfoodsunday', 'recipes'])
  })

  it('keeps the original category and drops one the user typed', () => {
    expect(keepCategory(tags, ['dinner', ' Category:Hacked'])).toEqual(['dinner', 'category:recipes'])
    expect(keepCategory([], ['a', 'category:x'])).toEqual(['a'])
  })
})
