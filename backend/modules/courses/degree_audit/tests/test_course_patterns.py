from backend.modules.courses.degree_audit.degree_audit import course_matches_pattern


def test_any_department_respects_the_number_pattern():
    assert course_matches_pattern("PHYS 499", "ANY X99")
    assert course_matches_pattern("MATH 199", "ANY X99")
    assert not course_matches_pattern("MATH 101", "ANY X99")


def test_any_department_accepts_any_wildcard_position():
    assert course_matches_pattern("CSCI 205", "ANY 2X5")
    assert course_matches_pattern("CSCI 299", "ANY XX9")
    assert not course_matches_pattern("CSCI 305", "ANY 2X5")


def test_number_patterns_can_be_any_length():
    assert course_matches_pattern("MATH 1234", "ANY 1XXX")
    assert course_matches_pattern("MATH 12345", "ANY X2345")
    assert not course_matches_pattern("MATH 1234", "ANY 1XX")


def test_any_xxx_still_matches_any_three_digit_course():
    assert course_matches_pattern("MATH 101", "ANY XXX")
    assert course_matches_pattern("CSCI 499", "ANY XXX")


def test_suffix_rules_are_unchanged():
    assert course_matches_pattern("ELCE 307L", "ANY XXXL")
    assert not course_matches_pattern("ELCE 307", "ANY XXXL")
    assert course_matches_pattern("ELCE 307", "ANY XXX")
    assert not course_matches_pattern("ELCE 307L", "ANY XXX")


def test_specific_department_still_filters():
    assert course_matches_pattern("CSCI 299", "CSCI X99")
    assert not course_matches_pattern("PHYS 299", "CSCI X99")
    assert not course_matches_pattern("CSCI 205", "CSCI X99")


def test_any_department_range():
    assert course_matches_pattern("MATH 215", "ANY 200-ANY 229")
    assert not course_matches_pattern("MATH 230", "ANY 200-ANY 229")
    assert not course_matches_pattern("MATH 15", "ANY 200-ANY 229")


def test_department_range_is_unchanged():
    assert course_matches_pattern("ANT 105", "ANT X00-ANT X29")
    assert not course_matches_pattern("HIST 105", "ANT X00-ANT X29")


def test_slash_alias_still_matches():
    assert course_matches_pattern("WCS 260/WLL 235", "ANY X60")
    assert course_matches_pattern("WLL 235", "ANY X35")
