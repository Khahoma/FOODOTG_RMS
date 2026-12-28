# POS Search Bar with Filtering - Design Specification

## Intent and Why
Users need to quickly find items in a large menu catalog. Currently, the POS interface only supports category filtering (All, Starters, Mains, etc.). Adding a search bar with advanced filtering options will improve user efficiency when browsing large item lists.

## Goals
- Add a search bar to the POS interface (public/index.html)
- Implement real-time search filtering items by name
- Add filter options for: category, diet type, and price range
- Ensure no data loss - use client-side filtering only
- Maintain backward compatibility with existing data

## Non-goals
- Server-side search endpoints (to avoid data migration risks)
- Database schema changes
- Any modifications to existing checkout or ordering functionality

## Constraints
- Client-side only implementation (filter in JavaScript)
- Must work with existing menuData array structure
- No changes to server.js database operations
- Must preserve all existing functionality

## Approaches Considered

### 1. Client-Side Search Bar (SELECTED)
- Add search input field in the UI
- Filter menuData array based on multiple criteria
- Real-time filtering as user types
- Pros: No database changes, no risk of data loss, fast, works offline
- Cons: Entire menu loaded into memory (acceptable for typical POS usage)

### 2. Server-Side Search API
- Create new API endpoint for searching items
- Query on the server side, return filtered results
- Pros: Scales to very large catalogs
- Cons: Requires server changes, potential data migration, more complex

### 3. Debounce-Limited Server Search
- Server search with 500ms debounce
- Pros: Better performance for huge menus
- Cons: Network dependency, potential data issues

## Selected Approach
**Client-Side Search Bar with Multiple Filters**

This approach is selected because:
1. Zero risk of data loss during deployment
2. No server/database changes required
3. Fast and responsive UX
4. Works offline after initial menu load
5. Easy to implement and test

## Implementation Details

### Files to Modify
1. `public/index.html` - Add search bar UI after category buttons
2. `public/app.js` - Add filtering logic and event handlers

### UI Elements to Add (in public/index.html)
After line 65 (after category buttons), add:
- Search input field with icon
- Filter dropdown for categories
- Filter dropdown for diet types
- Filter dropdown for price range
- Clear/active filters display

### JavaScript Functions to Add (in public/app.js)
1. `renderMenuWithFilters()` - Main rendering function that applies all filters
2. `applyFilters()` - Applies search text and filter selections
3. `filterBySearch()` - Filters by search text
4. `filterByCategory()` - Filters by selected category (existing + enhanced)
5. `filterByDietType()` - Filters by diet type
6. `filterByPriceRange()` - Filters by price range
7. `updateFilterCount()` - Shows number of active filters

### Data Flow
```
User types in search bar → applyFilters() called → filters menuData → renderMenuWithFilters() updates DOM
```

### Filter Options

| Filter Type | Options |
|------------|---------|
| Category | All, Starters, Mains, Drinks, Desserts |
| Diet Type | All, Veg, NonVeg, Sathvik |
| Price Range | All, 0-100, 100-200, 200-500, 500+ |
| Search | Free text search across item names |

### Safe Implementation Strategy
1. Add new functions without modifying existing ones
2. New filter state variables at top of app.js
3. New UI elements with proper IDs for JavaScript hooks
4. Default behavior matches current (no filters = all items shown)
5. All changes are additive - no destructive modifications

## What's Left to the Builder
1. Implement the UI elements in public/index.html
2. Implement the JavaScript filtering functions in public/app.js
3. Test with various menu sizes
4. Verify no data is affected by the changes