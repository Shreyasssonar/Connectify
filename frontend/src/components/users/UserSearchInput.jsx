import { SearchField } from "@heroui/react";

export function UserSearchInput({ value, onChange }) {
  return (
    <SearchField aria-label="Find people" value={value} onChange={onChange} className="w-full">
      <SearchField.Group>
        <SearchField.SearchIcon />
        <SearchField.Input placeholder="Search by name, @username, or email..." />
        {value ? <SearchField.ClearButton /> : null}
      </SearchField.Group>
    </SearchField>
  );
}
