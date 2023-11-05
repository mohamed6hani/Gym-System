# member.py

class Member:
    def __init__(self, member_id, name, phone_number, membership_plan, notes):
        self.member_id = member_id
        self.name = name
        self.phone_number = phone_number
        self.membership_plan = membership_plan
        self.notes = notes

    def to_list(self):
        return [self.member_id, self.name, self.phone_number, self.membership_plan, self.notes]
